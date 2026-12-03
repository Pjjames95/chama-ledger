from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from django.core.exceptions import ValidationError
from django.utils import timezone

from .fraud import check_rapid_loans

from .models import Group, Loan, LoanInstallment, JournalEntry, LoanGuarantor, ApprovalRequest
from .balances import member_savings_minor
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


def check_loan_eligibility(group: Group, member):
    """Returns the maximum amount a member can borrow based on their savings."""
    savings = member_savings_minor(group, member)
    multiplier = group.max_loan_to_savings_multiplier
    max_borrowable = int(savings * multiplier)
    return savings, multiplier, max_borrowable

def request_loan(*, group, member, principal_minor, purpose, term_periods, guarantor_emails=None):
    if principal_minor <= 0:
        raise ValidationError("Principal must be positive.")
    
    # Check savings eligibility
    savings, multiplier, max_borrowable = check_loan_eligibility(group, member)
    if principal_minor > max_borrowable:
        raise ValidationError(f"Loan exceeds maximum eligibility. You can borrow up to {max_borrowable} based on your savings of {savings}.")

    if Loan.objects.filter(group=group, member=member, status__in=Loan.ACTIVE_STATUSES).exists():
        raise ValidationError("Member already has an active loan.")
    if Loan.objects.filter(group=group, member=member, status=Loan.STATUS_REQUESTED).exists():
        raise ValidationError("Member already has a pending loan request.")

    loan = Loan.objects.create(
        group=group, member=member, principal_minor=principal_minor,
        purpose=purpose, term_periods=term_periods,
        interest_rate=group.loan_interest_rate,
        interest_type=group.loan_interest_type,
        repayment_frequency=group.repayment_frequency,
        penalty_rate=group.penalty_rate,
        status=Loan.STATUS_REQUESTED, requested_by=member,
    )
    check_rapid_loans(loan)

    # Process Guarantors
    if guarantor_emails:
        from django.contrib.auth import get_user_model
        User = get_user_model()
        for email in guarantor_emails:
            if email == member.email:
                continue # Can't guarantee yourself
            try:
                guarantor = User.objects.get(email=email)
                # Equally divide the guarantee amount
                amount_each = principal_minor // len(guarantor_emails)
                LoanGuarantor.objects.create(loan=loan, member=guarantor, amount_guaranteed_minor=amount_each)
            except User.DoesNotExist:
                pass

    return loan


def approve_loan(*, loan: Loan, approver, note: str = ""):
    if loan.status != Loan.STATUS_REQUESTED:
        raise ValidationError("Only requested loans can be approved.")
        
    # Ensure all guarantors have approved
    pending_guarantors = loan.guarantors.filter(status=LoanGuarantor.STATUS_PENDING).count()
    if pending_guarantors > 0:
        raise ValidationError(f"Cannot approve loan. {pending_guarantors} guarantors have not responded yet.")
        
    rejected_guarantors = loan.guarantors.filter(status=LoanGuarantor.STATUS_REJECTED).count()
    if rejected_guarantors > 0:
        raise ValidationError("Cannot approve loan. A guarantor rejected the request.")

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

    # Check if multi-level approval is required
    if loan.principal_minor >= loan.group.approval_threshold_minor:
        # Check if there is already a pending request to avoid duplicates
        if not ApprovalRequest.objects.filter(loan=loan, status=ApprovalRequest.STATUS_PENDING).exists():
            ApprovalRequest.objects.create(
                group=loan.group,
                request_type=ApprovalRequest.TYPE_LOAN,
                amount_minor=loan.principal_minor,
                description=f"Disbursement for Loan #{loan.id}",
                loan=loan,
                requested_by=treasurer,
            )
        raise ValidationError("Loan exceeds threshold. A secondary approval request has been sent to the Chairperson.")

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