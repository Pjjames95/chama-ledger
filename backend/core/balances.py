from django.db.models import Sum

from .models import JournalEntry


def _confirmed_qs():
    return JournalEntry.objects.filter(status=JournalEntry.STATUS_CONFIRMED)


def member_balance_minor(group, member):
    """Net position for a member: savings minus loans/outstanding (journal view)."""
    return (
        _confirmed_qs()
        .filter(group=group, member=member)
        .aggregate(total=Sum("amount_minor"))["total"]
        or 0
    )


def member_savings_minor(group, member):
    """Savings-only view: shares + welfare only, ignores loans/penalties."""
    qs = _confirmed_qs().filter(group=group, member=member)
    shares = qs.filter(entry_type=JournalEntry.TYPE_SHARE).aggregate(t=Sum("amount_minor"))["t"] or 0
    welfare = qs.filter(entry_type=JournalEntry.TYPE_WELFARE).aggregate(t=Sum("amount_minor"))["t"] or 0
    return shares + welfare


def group_cash_on_hand_minor(group):
    """Everything confirmed, summed with sign — that IS the cash movement."""
    return (
        _confirmed_qs()
        .filter(group=group)
        .aggregate(total=Sum("amount_minor"))["total"]
        or 0
    )


def group_outstanding_loans_minor(group):
    """Outstanding = disbursed (negative) net of repayments (positive), for loan types only."""
    qs = _confirmed_qs().filter(group=group).filter(
        entry_type__in=[
            JournalEntry.TYPE_LOAN_DISBURSEMENT,
            JournalEntry.TYPE_LOAN_REPAYMENT,
        ]
    )
    total = qs.aggregate(t=Sum("amount_minor"))["t"] or 0
    return -total   # disbursements are negative; flip so "outstanding" reads positive


def group_totals(group):
    return {
        "cash_on_hand_minor": group_cash_on_hand_minor(group),
        "outstanding_loans_minor": group_outstanding_loans_minor(group),
        "interest_earned_minor": _confirmed_qs()
            .filter(group=group, entry_type=JournalEntry.TYPE_PENALTY)
            .aggregate(t=Sum("amount_minor"))["t"] or 0,
        "penalties_collected_minor": _confirmed_qs()
            .filter(group=group, entry_type=JournalEntry.TYPE_PENALTY)
            .aggregate(t=Sum("amount_minor"))["t"] or 0,
        "total_shares_minor": _confirmed_qs()
            .filter(group=group, entry_type=JournalEntry.TYPE_SHARE)
            .aggregate(t=Sum("amount_minor"))["t"] or 0,
        "total_welfare_minor": _confirmed_qs()
            .filter(group=group, entry_type=JournalEntry.TYPE_WELFARE)
            .aggregate(t=Sum("amount_minor"))["t"] or 0,
    }