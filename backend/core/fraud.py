from .models import Flag, JournalEntry, Loan
from django.utils import timezone
from datetime import timedelta

def run_fraud_checks(entry: JournalEntry):
    """Runs a series of checks after a JournalEntry is created."""
    
    # Rule 1: Unusually Large Amount
    # Flag any single transaction > KES 50,000
    if entry.amount_minor >= 5000000:
        Flag.objects.create(
            group=entry.group,
            flag_type=Flag.FLAG_LARGE_AMOUNT,
            description=f"Transaction of {entry.amount_minor/100} KES exceeds the 50,000 KES threshold.",
            related_entry=entry,
            related_member=entry.member
        )

    # Rule 2: Rapid Reversals by Same Admin
    # Check if this admin has voided more than 3 entries in the last 24 hours
    if entry.entry_type == JournalEntry.TYPE_REVERSAL and entry.created_by:
        one_day_ago = timezone.now() - timedelta(hours=24)
        recent_reversals = JournalEntry.objects.filter(
            group=entry.group,
            entry_type=JournalEntry.TYPE_REVERSAL,
            created_by=entry.created_by,
            created_at__gte=one_day_ago
        ).count()
        
        if recent_reversals > 3:
            Flag.objects.create(
                group=entry.group,
                flag_type=Flag.FLAG_FREQUENT_VOIDS,
                description=f"Admin {entry.created_by.email} has performed {recent_reversals} reversals in the last 24 hours.",
                related_entry=entry,
                related_member=entry.member
            )

def check_rapid_loans(loan: Loan):
    """Flag if a member requests multiple loans in a short period."""
    thirty_days_ago = timezone.now() - timedelta(days=30)
    recent_loans = Loan.objects.filter(
        group=loan.group,
        member=loan.member,
        requested_at__gte=thirty_days_ago
    ).count()
    
    if recent_loans > 2:
        Flag.objects.create(
            group=loan.group,
            flag_type=Flag.FLAG_RAPID_LOANS,
            description=f"Member {loan.member.email} has made {recent_loans} loan requests in the last 30 days.",
            related_member=loan.member
        )