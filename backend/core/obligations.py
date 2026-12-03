from datetime import date, timedelta
import calendar
from django.db.models import Sum
from django.contrib.auth import get_user_model

from .models import Group, ContributionObligation, JournalEntry, Membership

User = get_user_model()

def get_period_dates(d: date, obligation_type: str, due_day: int = 5):
    """
    Returns (start_date, end_date, due_date) for the period containing date 'd'.
    """
    if obligation_type == ContributionObligation.TYPE_MONTHLY or obligation_type == "monthly":
        start = d.replace(day=1)
        if start.month == 12:
            end = start.replace(year=start.year + 1, month=1, day=1) - timedelta(days=1)
        else:
            end = start.replace(month=start.month + 1, day=1) - timedelta(days=1)
            
        last_day = calendar.monthrange(start.year, start.month)[1]
        actual_due_day = min(due_day, last_day) 
        due_date = start.replace(day=actual_due_day)
        
        return start, end, due_date
    else: # Weekly
        start = d - timedelta(days=d.weekday())
        end = start + timedelta(days=6)
        return start, end, start

def generate_obligations_for_current_period(group: Group, obligation_type: str = "monthly"):
    """
    Generates obligations for all active members for the *current* period.
    """
    today = date.today()
    start, end, due_date = get_period_dates(today, obligation_type, group.contribution_due_day)
    
    memberships = Membership.objects.filter(group=group).select_related("user")
    created_count = 0
    
    for m in memberships:
        if m.role == "admin":
            continue
            
        obligation, created = ContributionObligation.objects.get_or_create(
            group=group,
            member=m.user,
            period_start=start,
            obligation_type=obligation_type,
            defaults={
                "period_end": end,
                "expected_shares_minor": group.monthly_contribution_minor,
                "expected_welfare_minor": group.welfare_fee_minor,
            }
        )
        if created:
            created_count += 1
            
    return created_count, start, end

def get_compliance_summary(group: Group, obligation_type: str = "monthly"):
    """
    Calculates expected vs paid for all members for the current period.
    """
    today = date.today()
    start, end, due_date = get_period_dates(today, obligation_type, group.contribution_due_day)
    
    obligations = ContributionObligation.objects.filter(
        group=group, period_start=start
    ).select_related("member")
    
    summary = []
    
    for obl in obligations:
        paid_qs = JournalEntry.objects.filter(
            group=group,
            member=obl.member,
            status=JournalEntry.STATUS_CONFIRMED,
            created_at__date__gte=start,
            created_at__date__lte=end,
            entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE]
        )
        
        paid_shares = paid_qs.filter(entry_type=JournalEntry.TYPE_SHARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
        paid_welfare = paid_qs.filter(entry_type=JournalEntry.TYPE_WELFARE).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
        
        total_expected = obl.expected_shares_minor + obl.expected_welfare_minor
        total_paid = paid_shares + paid_welfare
        balance = total_expected - total_paid
        
        if balance <= 0:
            status = "Paid"
        elif total_paid > 0:
            status = "Partial"
        else:
            status = "Unpaid"
            
        summary.append({
            "member_email": obl.member.email,
            "member_name": obl.member.full_name,
            "expected_shares": obl.expected_shares_minor,
            "expected_welfare": obl.expected_welfare_minor,
            "total_expected": total_expected,
            "paid_shares": paid_shares,
            "paid_welfare": paid_welfare,
            "total_paid": total_paid,
            "balance": balance,
            "status": status,
        })
        
    return summary, start, end