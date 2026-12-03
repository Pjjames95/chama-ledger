from django.db import transaction
from django.core.exceptions import ValidationError

from .fraud import run_fraud_checks

from .models import JournalEntry


# Amount sign convention — one place to reason about it.
SIGN = {
    JournalEntry.TYPE_SHARE: +1,
    JournalEntry.TYPE_WELFARE: +1,
    JournalEntry.TYPE_FINE: +1,
    JournalEntry.TYPE_LOAN_REPAYMENT: +1,
    JournalEntry.TYPE_PENALTY: +1,
    JournalEntry.TYPE_ADJUSTMENT: +1,       # caller decides sign explicitly here
    JournalEntry.TYPE_MCHECO: -1,           # payout to member
    JournalEntry.TYPE_LOAN_DISBURSEMENT: -1,  # loan leaves the group cash
    JournalEntry.TYPE_REVERSAL: 1,          # sign taken from the reversed entry
}

IN_TYPES = {
    JournalEntry.TYPE_SHARE,
    JournalEntry.TYPE_WELFARE,
    JournalEntry.TYPE_FINE,
    JournalEntry.TYPE_LOAN_REPAYMENT,
    JournalEntry.TYPE_PENALTY,
}


def signed_amount(entry_type, amount_minor):
    """Return the correctly-signed amount for a journal write."""
    if amount_minor <= 0:
        raise ValidationError("amount_minor must be positive.")
    multiplier = SIGN.get(entry_type)
    if multiplier is None:
        raise ValidationError(f"Unknown entry_type: {entry_type}")
    return multiplier * amount_minor


@transaction.atomic
def write_entry(
    *,
    group,
    member,
    entry_type,
    amount_minor,
    method=JournalEntry.METHOD_CASH,
    status=JournalEntry.STATUS_CONFIRMED,
    mpesa_receipt=None,
    reference="",
    notes="",
    reversal_of=None,
    raw_payload=None,
    created_by,
    allow_negative=False,       # NEW: only honoured for ADJUSTMENT
):
    if entry_type == JournalEntry.TYPE_REVERSAL:
        if reversal_of is None:
            raise ValidationError("Reversal entries require reversal_of.")
        if reversal_of.status != JournalEntry.STATUS_CONFIRMED:
            raise ValidationError("Can only reverse a confirmed entry.")
        if reversal_of.reversals.exists():
            raise ValidationError("Entry has already been reversed.")
        amount_signed = -reversal_of.amount_minor
        member = reversal_of.member
        group = reversal_of.group
    elif entry_type == JournalEntry.TYPE_ADJUSTMENT and allow_negative:
        if amount_minor == 0:
            raise ValidationError("amount_minor must be non-zero.")
        amount_signed = amount_minor
    else:
        amount_signed = signed_amount(entry_type, amount_minor)

    entry = JournalEntry(
        group=group, member=member, entry_type=entry_type,
        amount_minor=amount_signed, method=method, status=status,
        mpesa_receipt=mpesa_receipt or None, reference=reference,
        notes=notes, reversal_of=reversal_of, raw_payload=raw_payload,
        created_by=created_by,
    )
    entry.full_clean(exclude=["reversal_of"] if entry_type != JournalEntry.TYPE_REVERSAL else None)
    entry.save()

    if entry_type == JournalEntry.TYPE_REVERSAL:
        JournalEntry.objects.filter(pk=reversal_of.pk).update(status=JournalEntry.STATUS_REVERSED)
    entry.save()
    
    if entry_type != JournalEntry.TYPE_REVERSAL: # Optional: avoid flagging reversals for reversals
        run_fraud_checks(entry) # <-- Trigger the rules engine

    return entry
