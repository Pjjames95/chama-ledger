import pytest
from datetime import date, timedelta
from django.core.management import call_command
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse

from core.models import Group, Loan, LoanInstallment, JournalEntry
from core.loans import request_loan, approve_loan, disburse_loan
from core.repayments import record_repayment, accrue_penalties
from core.balances import group_cash_on_hand_minor

User = get_user_model()


@pytest.fixture
def ctx(db):
    call_command("seed_group")
    return {
        "group": Group.objects.first(),
        "admin": User.objects.get(email="admin@chama.co.ke"),
        "member1": User.objects.get(email="member1@chama.co.ke"),
        "member2": User.objects.get(email="member2@chama.co.ke"),
    }


def _active_loan(ctx, principal=100000, term=4):
    ctx["group"].loan_interest_type = "flat"
    ctx["group"].save()
    loan = request_loan(group=ctx["group"], member=ctx["member1"],
                        principal_minor=principal, purpose="x", term_periods=term)
    approve_loan(loan=loan, approver=ctx["admin"])
    disburse_loan(loan=loan, treasurer=ctx["admin"])
    loan.refresh_from_db()
    return loan


def _login(email, password="password123"):
    c = APIClient()
    r = c.post(reverse("login"), {"email": email, "password": password}, format="json")
    c.credentials(HTTP_AUTHORIZATION=f"Token {r.data['token']}")
    return c


# --- Allocation order ---
def test_repayment_allocates_interest_before_principal(ctx):
    loan = _active_loan(ctx)
    record_repayment(loan=loan, amount_minor=10000, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    loan.refresh_from_db()
    inst1 = loan.installments.order_by("sequence").first()
    # flat 10% interest on 100,000 split 4 ways = 10,000 interest per installment
    # a 10,000 payment should fully cover installment 1 interest, 0 principal
    assert inst1.interest_paid_minor == 10000
    assert inst1.principal_paid_minor == 0


def test_repayment_continues_into_principal(ctx):
    loan = _active_loan(ctx)
    record_repayment(loan=loan, amount_minor=35000, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    loan.refresh_from_db()
    inst1 = loan.installments.order_by("sequence").first()
    # 10,000 to interest + 25,000 to principal (25,000 out of 25,000 due)
    assert inst1.interest_paid_minor == 10000
    assert inst1.principal_paid_minor == 25000


def test_overpayment_rejected(ctx):
    loan = _active_loan(ctx)
    total = sum(
        i.principal_due_minor + i.interest_due_minor for i in loan.installments.all()
    )
    with pytest.raises(Exception):
        record_repayment(loan=loan, amount_minor=total + 1, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])


# --- Status transitions ---
def test_partial_repayment_sets_repaying_status(ctx):
    loan = _active_loan(ctx)
    record_repayment(loan=loan, amount_minor=10000, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    loan.refresh_from_db()
    assert loan.status == Loan.STATUS_REPAYING


def test_full_repayment_closes_loan(ctx):
    loan = _active_loan(ctx)
    total = sum(
        i.principal_due_minor + i.interest_due_minor for i in loan.installments.all()
    )
    record_repayment(loan=loan, amount_minor=total, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    loan.refresh_from_db()
    assert loan.status == Loan.STATUS_CLOSED
    assert loan.closed_at is not None


# --- Penalties ---
def test_penalty_accrual_on_overdue_installments(ctx):
    loan = _active_loan(ctx)
    # Simulate: move due dates into the past
    past = date.today() - timedelta(days=14)
    for inst in loan.installments.all():
        inst.due_date = past
        inst.save(update_fields=["due_date"])

    entries = accrue_penalties(loan=loan, treasurer=ctx["admin"], as_of=date.today())
    assert len(entries) == loan.installments.count()
    # 5% penalty on each overdue installment's outstanding (10,000 interest + 25,000 principal)
    for e in entries:
        assert e.amount_minor > 0
        assert e.entry_type == JournalEntry.TYPE_PENALTY


def test_penalty_idempotent_same_day(ctx):
    loan = _active_loan(ctx)
    past = date.today() - timedelta(days=14)
    for inst in loan.installments.all():
        inst.due_date = past
        inst.save(update_fields=["due_date"])

    first = accrue_penalties(loan=loan, treasurer=ctx["admin"], as_of=date.today())
    second = accrue_penalties(loan=loan, treasurer=ctx["admin"], as_of=date.today())
    assert len(first) > 0
    assert len(second) == 0


def test_penalty_allocated_before_interest(ctx):
    loan = _active_loan(ctx)
    past = date.today() - timedelta(days=14)
    for inst in loan.installments.all():
        inst.due_date = past
        inst.save(update_fields=["due_date"])
    accrue_penalties(loan=loan, treasurer=ctx["admin"], as_of=date.today())
    loan.refresh_from_db()

    inst1 = loan.installments.order_by("sequence").first()
    penalty_accrued = inst1.penalty_accrued_minor
    assert penalty_accrued > 0

    record_repayment(loan=loan, amount_minor=penalty_accrued, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    loan.refresh_from_db()
    inst1.refresh_from_db()
    assert inst1.penalty_paid_minor == penalty_accrued
    assert inst1.interest_paid_minor == 0


# --- API ---
def test_admin_records_repayment_via_api(ctx):
    loan = _active_loan(ctx)
    admin = _login("admin@chama.co.ke")
    res = admin.post(reverse("loan-repay", args=[loan.id]), {"amount_minor": 30000}, format="json")
    assert res.status_code == 201
    assert res.data["loan_status"] == Loan.STATUS_REPAYING


def test_member_cannot_record_repayment_via_api(ctx):
    loan = _active_loan(ctx)
    member = _login("member1@chama.co.ke")
    res = member.post(reverse("loan-repay", args=[loan.id]), {"amount_minor": 30000}, format="json")
    assert res.status_code == 403


def test_repayment_writes_journal_entry_with_positive_amount(ctx):
    loan = _active_loan(ctx)
    before_cash = group_cash_on_hand_minor(ctx["group"])
    record_repayment(loan=loan, amount_minor=30000, method=JournalEntry.METHOD_CASH, treasurer=ctx["admin"])
    after_cash = group_cash_on_hand_minor(ctx["group"])
    assert after_cash - before_cash == 30000
    entry = JournalEntry.objects.filter(entry_type=JournalEntry.TYPE_LOAN_REPAYMENT).latest("id")
    assert entry.amount_minor == 30000