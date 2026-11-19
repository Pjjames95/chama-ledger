import pytest
from datetime import date
from django.core.management import call_command
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse

from core.models import Group, Loan, LoanInstallment, JournalEntry
from core.loans import request_loan, approve_loan, disburse_loan, build_schedule
from core.balances import group_cash_on_hand_minor

User = get_user_model()


@pytest.fixture
def ctx(db):
    call_command("seed_group")
    g = Group.objects.first()
    return {
        "group": g,
        "admin": User.objects.get(email="admin@chama.co.ke"),
        "member1": User.objects.get(email="member1@chama.co.ke"),
        "member2": User.objects.get(email="member2@chama.co.ke"),
    }


def _login(email, password="password123"):
    c = APIClient()
    r = c.post(reverse("login"), {"email": email, "password": password}, format="json")
    c.credentials(HTTP_AUTHORIZATION=f"Token {r.data['token']}")
    return c


# --- Schedule generation ---
def test_flat_interest_schedule_sums_correctly(ctx):
    ctx["group"].loan_interest_type = "flat"
    ctx["group"].save()
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="stock", term_periods=4)
    approve_loan(loan=loan, approver=ctx["admin"])
    loan.refresh_from_db()
    installments = list(loan.installments.all())
    assert len(installments) == 4
    assert sum(i.principal_due_minor for i in installments) == 100000
    # flat: each installment interest = 10% of principal (100,000 * 0.10 = 10,000)
    for i in installments:
        assert i.interest_due_minor == 10000


def test_reducing_interest_schedule(ctx):
    ctx["group"].loan_interest_type = "reducing"
    ctx["group"].save()
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="stock", term_periods=4)
    approve_loan(loan=loan, approver=ctx["admin"])
    loan.refresh_from_db()
    installments = list(loan.installments.all())
    # reducing: interest each = 10% of outstanding principal
    assert installments[0].interest_due_minor == 10000   # 10% of 100,000
    assert installments[1].interest_due_minor == 7500    # 10% of 75,000
    assert installments[2].interest_due_minor == 5000    # 10% of 50,000
    assert installments[3].interest_due_minor == 2500    # 10% of 25,000


# --- Single active loan rule ---
def test_cannot_have_two_active_loans(ctx):
    loan1 = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                         purpose="x", term_periods=2)
    approve_loan(loan=loan1, approver=ctx["admin"])
    with pytest.raises(Exception):
        request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=50000,
                     purpose="y", term_periods=2)


def test_cannot_have_two_pending_requests(ctx):
    request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                 purpose="x", term_periods=2)
    with pytest.raises(Exception):
        request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=50000,
                     purpose="y", term_periods=2)


# --- Approval snapshots settings ---
def test_approval_snapshots_group_settings(ctx):
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=2)
    ctx["group"].loan_interest_rate = 20
    ctx["group"].save()
    approve_loan(loan=loan, approver=ctx["admin"])
    loan.refresh_from_db()
    # Approval-time snapshot: rate is whatever the Group was set to at approval
    assert str(loan.interest_rate) == "20.00"
    # Prove it's frozen — change the group again, loan must not move
    ctx["group"].loan_interest_rate = 15
    ctx["group"].save()
    loan.refresh_from_db()
    assert str(loan.interest_rate) == "20.00"


# --- Disbursement writes journal ---
def test_disbursement_writes_journal_entry(ctx):
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=2)
    approve_loan(loan=loan, approver=ctx["admin"])
    before = group_cash_on_hand_minor(ctx["group"])
    disburse_loan(loan=loan, treasurer=ctx["admin"])
    after = group_cash_on_hand_minor(ctx["group"])
    assert after - before == -100000
    loan.refresh_from_db()
    assert loan.disbursement_entry is not None
    assert loan.status == Loan.STATUS_DISBURSED


# --- Endpoints ---
def test_member_requests_via_api(ctx):
    client = _login("member1@chama.co.ke")
    res = client.post(reverse("loan-list"), {
        "principal_minor": 200000, "purpose": "boda repair", "term_periods": 3,
    }, format="json")
    assert res.status_code == 201
    assert res.data["status"] == "requested"


def test_member_cannot_approve(ctx):
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=2)
    client = _login("member1@chama.co.ke")
    res = client.post(reverse("loan-approve", args=[loan.id]), {}, format="json")
    assert res.status_code == 403


def test_admin_approves_and_disburses(ctx):
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=2)
    admin = _login("admin@chama.co.ke")
    approve = admin.post(reverse("loan-approve", args=[loan.id]), {"note": "approved"}, format="json")
    assert approve.status_code == 200
    assert approve.data["status"] == "approved"
    assert len(approve.data["installments"]) == 2

    disburse = admin.post(reverse("loan-disburse", args=[loan.id]), {}, format="json")
    assert disburse.status_code == 200
    assert disburse.data["status"] == "disbursed"


def test_member_sees_only_own_loans(ctx):
    request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000, purpose="x", term_periods=2)
    request_loan(group=ctx["group"], member=ctx["member2"], principal_minor=50000, purpose="y", term_periods=2)
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("loan-list"))
    assert res.status_code == 200
    assert len(res.data) == 1
    assert res.data[0]["member_email"] == "member1@chama.co.ke"