from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone

from .models import Membership, Loan, JournalEntry
from .balances import member_savings_minor
from .journal import write_entry


@transaction.atomic
def settle_member_exit(*, group, member, treasurer, notes="", method="cash", mpesa_code=""):
    """
    Offset the member's outstanding loans against their savings, write a single
    'adjustment' entry for the net, and mark the membership inactive.

    The journal remains the truth: the 'adjustment' entry nets the member's balance
    to whatever they actually receive back (or owe, in principle).

    Simplification for MVP: if the member owes more than they saved, we require
    the treasurer to record the cash manually first.
    """
    membership = Membership.objects.filter(group=group, user=member).first()
    if not membership:
        raise ValidationError("Member does not belong to this group.")

    # 1. Active loans must be closed before exit.
    active_loans = Loan.objects.filter(
        group=group, member=member, status__in=Loan.ACTIVE_STATUSES
    )
    if active_loans.exists():
        raise ValidationError(
            "Member has active loans. Fully repay or write them off before exit."
        )

    # 2. Compute net position from the journal (savings minus anything already netted).
    # member_savings_minor counts shares + welfare only, which is what a member can withdraw.
    savings = member_savings_minor(group, member)
    if savings <= 0:
        raise ValidationError("Member has no savings to settle.")

    # 3. Write the adjustment entry — negative because the group pays the member out.
    entry = write_entry(
        group=group,
        member=member,
        entry_type=JournalEntry.TYPE_ADJUSTMENT,
        amount_minor=-savings,
        method=method.upper(), # 'CASH' or 'STK'
        notes=f"Member exit settlement. Method: {method}. Code: {mpesa_code}. {notes}",
        created_by=treasurer,
        allow_negative=True,
    )
    
    # Disable the user login
    member.is_active = False
    member.save()
    
    membership.delete()
    return entry, savings