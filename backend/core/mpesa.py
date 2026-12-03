import json
from decimal import Decimal
from datetime import datetime

from django.conf import settings
from django.core.exceptions import ValidationError
from django.contrib.auth import get_user_model
from django.utils import timezone
from django_daraja.mpesa.core import MpesaClient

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


def _extract_response_data(response):
    """
    django-daraja returns an MpesaResponse object, not a plain requests.Response.
    Different versions expose the payload differently. Try in order:
      1. response.json()  -> dict
      2. response.__dict__ -> dict
      3. json.loads(str(response))  -> last resort
    """
    if hasattr(response, "json") and callable(response.json):
        try:
            data = response.json()
            if isinstance(data, dict) and data:
                return data
        except Exception:
            pass

    raw_dict = getattr(response, "__dict__", None)
    if isinstance(raw_dict, dict) and raw_dict:
        for key in ("response", "_content", "data"):
            nested = raw_dict.get(key)
            if isinstance(nested, dict) and nested:
                return nested
        return raw_dict

    try:
        data = json.loads(str(response))
        if isinstance(data, dict):
            return data
    except Exception:
        pass

    return {}


def _get_case_insensitive(data, *keys):
    """Return the first matching value across a set of candidate keys."""
    if not isinstance(data, dict):
        return None
    lower = {k.lower(): v for k, v in data.items()}
    for key in keys:
        if key in data:
            return data[key]
        if key.lower() in lower:
            return lower[key.lower()]
    return None


def initiate_stk(*, group, member, entry_type, amount_minor, phone_number, initiated_by):
    """
    Fires STK Push to Safaricom and records a PendingStkRequest.
    Returns the PendingStkRequest. Does NOT write to the journal yet —
    that only happens on a successful callback.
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

    client = MpesaClient()
    response = client.stk_push(
        phone,
        amount_kes,
        account_reference=f"CHAMA-{group.id}",
        transaction_desc=entry_type,
        callback_url=settings.MPESA_CALLBACK_URL,
    )

    # --- Detect HTTP-level failure before parsing ---
    response_status = getattr(response, "status_code", 200)
    if response_status >= 400:
        try:
            error_body = response.json()
        except Exception:
            error_body = getattr(response, "text", str(response))
        raise ValidationError(
            f"STK Push failed: status={response_status} body={error_body}"
        )

    data = _extract_response_data(response)

    # If Daraja returned an errorCode despite HTTP 200, surface it
    error_code = _get_case_insensitive(data, "errorCode", "error_code")
    if error_code:
        error_msg = _get_case_insensitive(data, "errorMessage", "error_message") or "Unknown Daraja error"
        raise ValidationError(f"STK Push failed: {error_code} - {error_msg}")

    checkout_id = _get_case_insensitive(data, "CheckoutRequestID", "checkout_request_id")
    merchant_id = _get_case_insensitive(data, "MerchantRequestID", "merchant_request_id")

    if not checkout_id:
        raise ValidationError(
            f"STK Push returned no CheckoutRequestID. Raw data: {data}"
        )

    return PendingStkRequest.objects.create(
        group=group,
        member=member,
        entry_type=entry_type,
        amount_minor=int(amount_minor),
        phone_number=phone,
        checkout_request_id=checkout_id,
        merchant_request_id=merchant_id or "",
        created_by=initiated_by,
    )


def handle_callback(payload: dict):
    """
    Called from the callback view with the raw JSON body.
    Idempotent: if the receipt already exists, does nothing.
    Returns (status_str, message).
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
            amount_minor = req.amount_minor # Fallback to the requested amount
            
        phone = str(meta.get("PhoneNumber", req.phone_number))
        
        req.mpesa_receipt = receipt

        # 1. Log the raw M-Pesa transaction for the Reconciliation module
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

        # 2. Route to journal based on entry_type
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
                
                # Clean up the M-Pesa tx so it doesn't sit as "matched"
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
            
        # 3. Mark the M-Pesa transaction as matched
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