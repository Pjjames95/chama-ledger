from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from django.core.exceptions import ValidationError
from django.utils import timezone

from .models import Group, Loan, LoanInstallment, JournalEntry
from .journal import write_entry

User = None  # lazy import to avoid circular


def _add_period(d: date, frequency: str, n: int) -> date:
    """Return d advanced by n periods of frequency (monthly or weekly)."""
    if frequency == "weekly":
        return d + timedelta(weeks=n)
    # monthly — add months without a dateutil dependency
    year = d.year + (d.month - 1 + n) // 12
    month = (d.month - 1 + n) % 12 + 1
    # clamp day to last day of month if necessary
    import calendar
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _round_minor(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def build_schedule(loan: Loan, start: date) -> list[LoanInstallment]:
    """
    Build a list of LoanInstallment (unsaved) for a loan.
    Supports flat and reducing-balance interest, monthly or weekly periods.

    Convention:
      - interest_rate is per period (monthly for 'monthly', weekly for 'weekly')
      - principal is divided evenly across installments, remainder added to the last one
      - flat:      interest_each = principal * rate / 100
      - reducing:  interest_n = outstanding_principal * rate / 100
    """
    rate = Decimal(loan.interest_rate) / Decimal("100")
    term = loan.term_periods
    principal_total = loan.principal_minor

    # principal split — remainder on last installment so it sums exactly
    base = principal_total // term
    remainder = principal_total - base * term

    installments = []
    outstanding = principal_total

    for i in range(1, term + 1):
        principal_due = base + (remainder if i == term else 0)
        if loan.interest_type == "flat":
            interest_due = _round_minor(Decimal(principal_total) * rate)
        else:  # reducing
            interest_due = _round_minor(Decimal(outstanding) * rate)

        installments.append(LoanInstallment(
            loan=loan,
            sequence=i,
            due_date=_add_period(start, loan.repayment_frequency, i),
            principal_due_minor=principal_due,
            interest_due_minor=interest_due,
        ))
        outstanding -= principal_due

    return installments


def request_loan(*, group: Group, member, principal_minor: int, purpose: str, term_periods: int):
    """Member submits a loan request. Interest/frequency snapshotted at approval."""
    if principal_minor <= 0:
        raise ValidationError("Principal must be positive.")
    if term_periods <= 0:
        raise ValidationError("Term must be at least 1 installment.")

    # Single-active-loan rule
    if Loan.objects.filter(
        group=group, member=member, status__in=Loan.ACTIVE_STATUSES
    ).exists():
        raise ValidationError("Member already has an active loan.")

    # Reject if there's already a pending request too
    if Loan.objects.filter(
        group=group, member=member, status=Loan.STATUS_REQUESTED
    ).exists():
        raise ValidationError("Member already has a pending loan request.")

    if not member.memberships.filter(group=group).exists():
        raise ValidationError("Member does not belong to this group.")

    return Loan.objects.create(
        group=group,
        member=member,
        principal_minor=principal_minor,
        purpose=purpose,
        term_periods=term_periods,
        # placeholder values until approval snapshots them from Group
        interest_rate=group.loan_interest_rate,
        interest_type=group.loan_interest_type,
        repayment_frequency=group.repayment_frequency,
        penalty_rate=group.penalty_rate,
        status=Loan.STATUS_REQUESTED,
        requested_by=member,
    )


def approve_loan(*, loan: Loan, approver, note: str = ""):
    if loan.status != Loan.STATUS_REQUESTED:
        raise ValidationError("Only requested loans can be approved.")

    # Snapshot the CURRENT group settings at approval time
    group = loan.group
    loan.interest_rate = group.loan_interest_rate
    loan.interest_type = group.loan_interest_type
    loan.repayment_frequency = group.repayment_frequency
    loan.penalty_rate = group.penalty_rate
    loan.status = Loan.STATUS_APPROVED
    loan.decided_by = approver
    loan.decided_at = timezone.now()
    loan.decision_note = note
    loan.save()

    # Generate schedule starting one period after approval
    start = timezone.now().date()
    installments = build_schedule(loan, start)
    LoanInstallment.objects.bulk_create(installments)
    return loan


def reject_loan(*, loan: Loan, approver, note: str = ""):
    if loan.status != Loan.STATUS_REQUESTED:
        raise ValidationError("Only requested loans can be rejected.")
    loan.status = Loan.STATUS_REJECTED
    loan.decided_by = approver
    loan.decided_at = timezone.now()
    loan.decision_note = note
    loan.save()
    return loan


def disburse_loan(*, loan: Loan, treasurer, notes: str = ""):
    if loan.status != Loan.STATUS_APPROVED:
        raise ValidationError("Only approved loans can be disbursed.")

    entry = write_entry(
        group=loan.group,
        member=loan.member,
        entry_type=JournalEntry.TYPE_LOAN_DISBURSEMENT,
        amount_minor=loan.principal_minor,
        method=JournalEntry.METHOD_CASH,
        notes=notes or f"Disbursement for loan #{loan.pk}",
        created_by=treasurer,
    )
    loan.disbursement_entry = entry
    loan.status = Loan.STATUS_DISBURSED
    loan.disbursed_at = timezone.now()
    loan.save()
    return loan