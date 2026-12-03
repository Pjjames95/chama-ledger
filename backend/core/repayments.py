from django.core.exceptions import ValidationError
from django.db import transaction

from .models import Loan, LoanInstallment, JournalEntry, Notification
from .journal import write_entry


def _installments_in_order(loan: Loan):
    return list(loan.installments.order_by("due_date", "sequence"))


def _apply_to_installment(inst: LoanInstallment, amount: int) -> int:
    """
    Apply `amount` to this installment using penalty -> interest -> principal.
    Returns the leftover (unallocated) amount.
    """
    remaining = amount

    # 1. Penalty
    penalty_outstanding = max(inst.penalty_accrued_minor - inst.penalty_paid_minor, 0)
    take = min(penalty_outstanding, remaining)
    inst.penalty_paid_minor += take
    remaining -= take
    if remaining == 0:
        return 0

    # 2. Interest
    interest_outstanding = max(inst.interest_due_minor - inst.interest_paid_minor, 0)
    take = min(interest_outstanding, remaining)
    inst.interest_paid_minor += take
    remaining -= take
    if remaining == 0:
        return 0

    # 3. Principal
    principal_outstanding = max(inst.principal_due_minor - inst.principal_paid_minor, 0)
    take = min(principal_outstanding, remaining)
    inst.principal_paid_minor += take
    remaining -= take
    return remaining


@transaction.atomic
def record_repayment(*, loan: Loan, amount_minor: int, method: str, treasurer,
                     mpesa_receipt: str = None, notes: str = ""):
    """
    Allocate a repayment across the loan's installments.
    Returns the journal entry that was written.
    """
    if loan.status not in (Loan.STATUS_DISBURSED, Loan.STATUS_REPAYING):
        raise ValidationError("Only disbursed or repaying loans can receive repayments.")
    if amount_minor <= 0:
        raise ValidationError("Repayment amount must be positive.")

    # Remaining unpaid balance — refuse overpayments.
    total_outstanding = sum(
        max(i.penalty_accrued_minor - i.penalty_paid_minor, 0)
        + max(i.interest_due_minor - i.interest_paid_minor, 0)
        + max(i.principal_due_minor - i.principal_paid_minor, 0)
        for i in loan.installments.all()
    )
    if amount_minor > total_outstanding:
        raise ValidationError(
            f"Repayment exceeds outstanding balance of {total_outstanding} minor units."
        )

    # Write the journal entry FIRST — the ledger is the source of truth.
    entry = write_entry(
        group=loan.group,
        member=loan.member,
        entry_type=JournalEntry.TYPE_LOAN_REPAYMENT,
        amount_minor=amount_minor,
        method=method,
        mpesa_receipt=mpesa_receipt,
        reference=f"Loan #{loan.pk} repayment",
        notes=notes,
        created_by=treasurer,
    )

    # Then apply the amount across installments.
    remaining = amount_minor
    for inst in _installments_in_order(loan):
        if remaining == 0:
            break
        remaining = _apply_to_installment(inst, remaining)
        inst.save(update_fields=[
            "penalty_paid_minor", "interest_paid_minor", "principal_paid_minor",
        ])

    if remaining != 0:
        # Should not happen because we checked total_outstanding above,
        # but guard against races.
        raise ValidationError("Could not fully allocate repayment. Contact administrator.")

    # Status transition
    if loan.status == Loan.STATUS_DISBURSED:
        loan.status = Loan.STATUS_REPAYING
        loan.save(update_fields=["status"])

    if all(i.is_paid for i in loan.installments.all()):
        from django.utils import timezone
        loan.status = Loan.STATUS_CLOSED
        loan.closed_at = timezone.now()
        loan.save(update_fields=["status", "closed_at"])

    return entry


@transaction.atomic
def accrue_penalties(*, loan: Loan, treasurer, as_of=None):
    """
    For each overdue installment whose outstanding > 0, write a penalty journal entry
    equal to penalty_rate% of its overdue (penalty+interest+principal) outstanding.
    Idempotent per day per installment via reference string.
    Returns the list of entries written.
    """
    from datetime import date
    from decimal import Decimal, ROUND_HALF_UP
    from django.utils import timezone

    as_of = as_of or timezone.now().date()
    rate = Decimal(loan.penalty_rate) / Decimal("100")
    written = []

    for inst in loan.installments.filter(due_date__lt=as_of):
        outstanding = (
            max(inst.penalty_accrued_minor - inst.penalty_paid_minor, 0)
            + max(inst.interest_due_minor - inst.interest_paid_minor, 0)
            + max(inst.principal_due_minor - inst.principal_paid_minor, 0)
        )
        if outstanding <= 0:
            continue

        tag = f"Penalty loan #{loan.pk} inst #{inst.sequence} on {as_of.isoformat()}"
        if JournalEntry.objects.filter(group=loan.group, reference=tag).exists():
            continue   # already accrued today

        penalty = int((Decimal(outstanding) * rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        if penalty <= 0:
            continue

        entry = write_entry(
            group=loan.group,
            member=loan.member,
            entry_type=JournalEntry.TYPE_PENALTY,
            amount_minor=penalty,
            method=JournalEntry.METHOD_SYSTEM,
            reference=tag,
            created_by=treasurer,
        )
        inst.penalty_accrued_minor += penalty
        inst.save(update_fields=["penalty_accrued_minor"])
        written.append(entry)

        Notification.objects.create(
            group=loan.group,
            user=loan.member,
            notification_type="loan",
            title="Penalty Applied",
            message=f"A penalty of KES {penalty / 100:,.2f} was added to your loan for the installment due on {inst.due_date}."
        )

    return written