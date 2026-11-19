from django.core.exceptions import ValidationError
from django.contrib.auth import get_user_model

from .models import Group, JournalEntry
from .journal import write_entry


CASH_TYPES = {
    JournalEntry.TYPE_SHARE,
    JournalEntry.TYPE_WELFARE,
    JournalEntry.TYPE_FINE,
    JournalEntry.TYPE_MCHECO,
}

User = get_user_model()


def record_cash_contribution(*, group, treasurer, member_email, entry_type, amount_minor,
                             reference="", notes=""):
    """
    Record a cash contribution. Returns the new JournalEntry.
    Validation is intentionally strict — cash is the only manual path and we
    cannot afford silent typos in the ledger.
    """
    if entry_type not in CASH_TYPES:
        raise ValidationError(f"entry_type {entry_type!r} not allowed via cash path.")

    try:
        member = User.objects.get(email=member_email)
    except User.DoesNotExist:
        raise ValidationError("Member not found.")

    if not member.memberships.filter(group=group).exists():
        raise ValidationError("Member does not belong to this group.")

    return write_entry(
        group=group,
        member=member,
        entry_type=entry_type,
        amount_minor=amount_minor,
        method=JournalEntry.METHOD_CASH,
        status=JournalEntry.STATUS_CONFIRMED,
        reference=reference,
        notes=notes,
        created_by=treasurer,
    )


def void_contribution(*, entry, treasurer, reason=""):
    """
    Void a contribution by writing a reversal. Returns the reversal entry.
    Guards:
      - Only cash-method contributions can be voided here. STK-void comes later
        (Step 4) with its own safeguards (e.g. never void if Safaricom confirms).
      - Already-reversed entries raise.
    """
    if entry.method != JournalEntry.METHOD_CASH:
        raise ValidationError("Only cash entries can be voided through this endpoint.")
    if entry.status == JournalEntry.STATUS_REVERSED:
        raise ValidationError("Entry is already reversed.")
    if entry.entry_type == JournalEntry.TYPE_REVERSAL:
        raise ValidationError("Cannot void a reversal entry.")

    return write_entry(
        group=entry.group,
        member=entry.member,
        entry_type=JournalEntry.TYPE_REVERSAL,
        amount_minor=abs(entry.amount_minor),
        method=JournalEntry.METHOD_SYSTEM,
        notes=reason or f"Void of entry #{entry.id}",
        reversal_of=entry,
        created_by=treasurer,
    )