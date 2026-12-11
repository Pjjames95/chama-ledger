import json
import base64
import requests
from decimal import Decimal
from datetime import datetime

from django.conf import settings
from django.core.exceptions import ValidationError
from django.contrib.auth import get_user_model
from django.utils import timezone

from .models import Group, JournalEntry, PendingStkRequest, MpesaTransaction, Loan
from .journal import write_entry
from .repayments import record_repayment

User = get_user_model()

STK_TYPES = {
    JournalEntry.TYPE_SHARE,
    JournalEntry.TYPE_WELFARE,
    JournalEntry.TYPE_LOAN_REPAYMENT,
}


def _normalize_phone(phone):
    """0712345678 / +254712345678 -> 254712345678"""
    p = (phone or "").strip().replace(" ", "").replace("+", "")
    if p.startswith("0"):
        p = "254" + p[1:]
    if not p.startswith("254") or len(p) != 12:
        raise ValidationError("Phone must be a valid Kenyan number (e.g. 0712345678).")
    return p


def _get_access_token():
    """Fetch OAuth token from Safaricom."""
    url = "https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials"
    if settings.MPESA_ENVIRONMENT == "sandbox":
        url = "https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials"

    response = requests.get(url, auth=(settings.MPESA_CONSUMER_KEY, settings.MPESA_CONSUMER_SECRET))
    
    if response.status_code != 200:
        raise ValidationError(f"Failed to get M-Pesa token: {response.text}")
    
    return response.json().get("access_token")


def initiate_stk(*, group, member, entry_type, amount_minor, phone_number, initiated_by):
    """
    Fires STK Push to Safaricom using manual requests to ensure exact payload control.
    """
    if entry_type not in STK_TYPES:
        raise ValidationError(f"STK Push not allowed for {entry_type!r}.")
    if amount_minor is None or int(amount_minor) <= 0:
        raise ValidationError("Amount must be positive.")

    member = User.objects.get(email=member.email)  # refresh
    if not member.memberships.filter(group=group).exists():
        raise ValidationError("Member does not belong to this group.")

    phone = _normalize_phone(phone_number)
    amount_kes = int(Decimal(int(amount_minor)) / 100)

    if amount_kes < 1:
        raise ValidationError("Amount must be at least KES 1 (100 minor units).")

    # 1. Generate Password & Timestamp
    timestamp = datetime.now().strftime('%Y%m%d%H%M%S')
    password_str = f"{settings.MPESA_SHORTCODE}{settings.MPESA_PASSKEY}{timestamp}"
    password = base64.b64encode(password_str.encode()).decode()

    # 2. Get Access Token
    access_token = _get_access_token()

    # 3. Construct Payload
    # Determine Transaction Type
    if getattr(settings, "MPESA_TRANSACTION_TYPE", "") == "CustomerBuyGoodsOnline":
        transaction_type = "CustomerBuyGoodsOnline"
        party_b = getattr(settings, "MPESA_TILL_NUMBER", settings.MPESA_SHORTCODE)
    else:
        transaction_type = "CustomerPayBillOnline"
        party_b = settings.MPESA_SHORTCODE

    # Allow overriding via env if needed
    if hasattr(settings, "MPESA_TRANSACTION_TYPE"):
        transaction_type = settings.MPESA_TRANSACTION_TYPE

    payload = {
        "BusinessShortCode": settings.MPESA_SHORTCODE,
        "Password": password,
        "Timestamp": timestamp,
        "TransactionType": transaction_type,
        "Amount": amount_kes,
        "PartyA": phone,
        "PartyB": party_b,
        "PhoneNumber": phone,
        "CallBackURL": settings.MPESA_CALLBACK_URL,
        "AccountReference": f"CHAMA-{group.id}",
        "TransactionDesc": entry_type,
    }

    headers = {
        "Authorization": f"Bearer {access_token}",
        "Content-Type": "application/json"
    }

    # 4. Send to Safaricom
    stk_url = "https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest"
    if settings.MPESA_ENVIRONMENT == "sandbox":
        stk_url = "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest"

    response = requests.post(stk_url, json=payload, headers=headers)
    data = response.json()

    if response.status_code != 200 or "CheckoutRequestID" not in data:
        error_msg = data.get("errorMessage", response.text)
        raise ValidationError(f"STK Push failed: {error_msg}")

    # 5. Save Pending Request
    return PendingStkRequest.objects.create(
        group=group,
        member=member,
        entry_type=entry_type,
        amount_minor=int(amount_minor),
        phone_number=phone,
        checkout_request_id=data["CheckoutRequestID"],
        merchant_request_id=data.get("MerchantRequestID", ""),
        created_by=initiated_by,
    )


def handle_callback(payload: dict):
    """
    Called from the callback view with the raw JSON body.
    Idempotent: if the receipt already exists, does nothing.
    """
    body = payload.get("Body", {})
    stk = body.get("stkCallback", {})
    checkout_id = stk.get("CheckoutRequestID")
    result_code = str(stk.get("ResultCode", ""))
    result_desc = stk.get("ResultDesc", "")
    merchant_id = stk.get("MerchantRequestID", "")

    try:
        req = PendingStkRequest.objects.get(checkout_request_id=checkout_id)
    except PendingStkRequest.DoesNotExist:
        return "ignored", "Unknown CheckoutRequestID"

    if req.status != PendingStkRequest.STATUS_PENDING:
        return "duplicate", "Already processed"

    req.result_code = result_code
    req.result_desc = result_desc
    req.raw_callback = payload
    req.merchant_request_id = merchant_id or req.merchant_request_id

    if result_code == "0":
        items = stk.get("CallbackMetadata", {}).get("Item", [])
        meta = {i.get("Name"): i.get("Value") for i in items}
        receipt = meta.get("MpesaReceiptNumber", "")
        
        # Safaricom sends Amount as a decimal string, e.g. "10.00"
        raw_amount = meta.get("Amount", 0)
        try:
            amount_minor = int(Decimal(str(raw_amount)) * 100)
        except Exception:
            amount_minor = req.amount_minor
            
        phone = str(meta.get("PhoneNumber", req.phone_number))
        
        req.mpesa_receipt = receipt

        # 1. Log the raw M-Pesa transaction
        mp_tx, created = MpesaTransaction.objects.get_or_create(
            receipt_number=receipt,
            defaults={
                "group": req.group,
                "amount_minor": amount_minor,
                "phone_number": phone,
                "transaction_date": timezone.now()
            }
        )

        if not created:
            req.status = PendingStkRequest.STATUS_SUCCESS
            req.save()
            return "duplicate", "Receipt already recorded"

        # 2. Route to journal
        if req.entry_type == JournalEntry.TYPE_LOAN_REPAYMENT:
            loan = (
                Loan.objects.filter(
                    group=req.group, member=req.member,
                    status__in=[Loan.STATUS_DISBURSED, Loan.STATUS_REPAYING],
                ).order_by("-id").first()
            )
            if not loan:
                req.status = PendingStkRequest.STATUS_FAILED
                req.result_desc = "No active loan for this member"
                req.save()
                mp_tx.delete()
                return "failed", "No active loan"
                
            entry = record_repayment(
                loan=loan,
                amount_minor=amount_minor,
                method=JournalEntry.METHOD_STK,
                treasurer=req.created_by,
                mpesa_receipt=receipt or None,
                notes=f"STK {checkout_id}",
            )
        else:
            entry = write_entry(
                group=req.group,
                member=req.member,
                entry_type=req.entry_type,
                amount_minor=amount_minor,
                method=JournalEntry.METHOD_STK,
                status=JournalEntry.STATUS_CONFIRMED,
                mpesa_receipt=receipt or None,
                reference=f"STK {checkout_id}",
                raw_payload=payload,
                created_by=req.created_by,
            )
            
        # 3. Mark as matched
        mp_tx.status = MpesaTransaction.STATUS_MATCHED
        mp_tx.matched_journal_entry = entry
        mp_tx.save()

        req.status = PendingStkRequest.STATUS_SUCCESS
        req.journal_entry = entry
        req.save()
        return "success", receipt

    req.status = PendingStkRequest.STATUS_FAILED
    req.save()
    return "failed", result_desc