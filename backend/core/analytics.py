from datetime import date, timedelta
from django.db.models import Sum
from django.utils import timezone

from .models import Group, JournalEntry, Loan, ContributionObligation, Membership

def calculate_financial_health(group: Group):
    # 1. Total Savings (Shares + Welfare)
    total_savings = JournalEntry.objects.filter(
        group=group, status=JournalEntry.STATUS_CONFIRMED,
        entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE]
    ).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0

    # 2. Total Loans Disbursed (Historical)
    total_disbursed = abs(JournalEntry.objects.filter(
        group=group, status=JournalEntry.STATUS_CONFIRMED,
        entry_type=JournalEntry.TYPE_LOAN_DISBURSEMENT
    ).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0)

    # 3. Total Repayments Received
    total_repaid = JournalEntry.objects.filter(
        group=group, status=JournalEntry.STATUS_CONFIRMED,
        entry_type=JournalEntry.TYPE_LOAN_REPAYMENT
    ).aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0

    # 4. Loan Recovery Rate (Repaid / Disbursed)
    recovery_rate = (total_repaid / total_disbursed * 100) if total_disbursed > 0 else 0

    # 5. Active Loans vs Defaulted
    active_loans = Loan.objects.filter(group=group, status__in=Loan.ACTIVE_STATUSES).count()
    defaulted_loans = Loan.objects.filter(group=group, status=Loan.STATUS_DEFAULTED).count()
    total_loans = active_loans + defaulted_loans + Loan.objects.filter(group=group, status=Loan.STATUS_CLOSED).count()
    
    default_rate = (defaulted_loans / total_loans * 100) if total_loans > 0 else 0

    # 6. Contribution Compliance (Current Month)
    today = date.today()
    start = today.replace(day=1)
    obligations = ContributionObligation.objects.filter(group=group, period_start=start)
    total_expected = sum(o.expected_shares_minor + o.expected_welfare_minor for o in obligations)
    
    paid_qs = JournalEntry.objects.filter(
        group=group, status=JournalEntry.STATUS_CONFIRMED,
        created_at__date__gte=start,
        entry_type__in=[JournalEntry.TYPE_SHARE, JournalEntry.TYPE_WELFARE]
    )
    total_paid = paid_qs.aggregate(Sum("amount_minor"))["amount_minor__sum"] or 0
    
    compliance_rate = (total_paid / total_expected * 100) if total_expected > 0 else 0

    return {
        "total_savings_minor": total_savings,
        "total_disbursed_minor": total_disbursed,
        "total_repaid_minor": total_repaid,
        "recovery_rate_percent": round(recovery_rate, 1),
        "active_loans": active_loans,
        "defaulted_loans": defaulted_loans,
        "default_rate_percent": round(default_rate, 1),
        "compliance_rate_percent": round(compliance_rate, 1),
    }