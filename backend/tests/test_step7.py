import pytest
from datetime import date
from django.core.management import call_command
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse

from core.models import Group, Loan, JournalEntry, Membership
from core.loans import request_loan, approve_loan, disburse_loan
from core.journal import write_entry
from core.repayments import record_repayment
from core.balances import member_savings_minor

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


def _login(email, password="password123"):
    c = APIClient()
    r = c.post(reverse("login"), {"email": email, "password": password}, format="json")
    c.credentials(HTTP_AUTHORIZATION=f"Token {r.data['token']}")
    return c


# --- CSV statement ---
def test_member_statement_csv_contains_entries(ctx):
    write_entry(group=ctx["group"], member=ctx["member1"], entry_type="share",
                amount_minor=200000, created_by=ctx["admin"])
    write_entry(group=ctx["group"], member=ctx["member1"], entry_type="welfare",
                amount_minor=10000, created_by=ctx["admin"])
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("statement-member", args=[ctx["member1"].email]))
    assert res.status_code == 200
    assert res["Content-Type"].startswith("text/csv")
    body = res.content.decode()
    assert "share" in body
    assert "welfare" in body
    assert "Net balance" in body


def test_member_cannot_download_other_statement(ctx):
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("statement-member", args=[ctx["member2"].email]))
    assert res.status_code == 403


def test_admin_can_download_group_statement(ctx):
    write_entry(group=ctx["group"], member=ctx["member1"], entry_type="share",
                amount_minor=100000, created_by=ctx["admin"])
    client = _login("admin@chama.co.ke")
    res = client.get(reverse("statement-group"))
    assert res.status_code == 200
    assert "group_statement" in res["Content-Disposition"]


def test_member_cannot_download_group_statement(ctx):
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("statement-group"))
    assert res.status_code == 403


# --- Member summary ---
def test_member_summary_shows_all_members_with_savings(ctx):
    write_entry(group=ctx["group"], member=ctx["member1"], entry_type="share",
                amount_minor=300000, created_by=ctx["admin"])
    client = _login("admin@chama.co.ke")
    res = client.get(reverse("members-summary"))
    assert res.status_code == 200
    emails = {row["email"]: row for row in res.data}
    assert emails["member1@chama.co.ke"]["savings_minor"] == 300000
    assert emails["member2@chama.co.ke"]["savings_minor"] == 0


# --- Next due ---
def test_member_next_due_empty_when_no_loan(ctx):
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("loan-next-due"))
    assert res.status_code == 200
    assert res.data["loan"] is None


def test_member_next_due_returns_first_unpaid_installment(ctx):
    ctx["group"].loan_interest_type = "flat"
    ctx["group"].save()
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=4)
    approve_loan(loan=loan, approver=ctx["admin"])
    disburse_loan(loan=loan, treasurer=ctx["admin"])
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("loan-next-due"))
    assert res.status_code == 200
    assert res.data["next_due"]["sequence"] == 1


# --- Member exit ---
def test_member_exit_writes_settlement_and_removes_membership(ctx):
    write_entry(group=ctx["group"], member=ctx["member2"], entry_type="share",
                amount_minor=150000, created_by=ctx["admin"])
    write_entry(group=ctx["group"], member=ctx["member2"], entry_type="welfare",
                amount_minor=5000, created_by=ctx["admin"])
    assert member_savings_minor(ctx["group"], ctx["member2"]) == 155000

    client = _login("admin@chama.co.ke")
    res = client.post(reverse("member-exit", args=[ctx["member2"].email]), {"notes": "relocating"}, format="json")
    assert res.status_code == 201
    assert res.data["settled_minor"] == 155000

    # Membership removed
    assert not Membership.objects.filter(group=ctx["group"], user=ctx["member2"]).exists()

    # Settlement entry is negative adjustment
    entry = JournalEntry.objects.get(pk=res.data["journal_entry_id"])
    assert entry.entry_type == JournalEntry.TYPE_ADJUSTMENT
    assert entry.amount_minor == -155000


def test_member_exit_blocked_when_active_loan(ctx):
    ctx["group"].loan_interest_type = "flat"
    ctx["group"].save()
    loan = request_loan(group=ctx["group"], member=ctx["member1"], principal_minor=100000,
                        purpose="x", term_periods=2)
    approve_loan(loan=loan, approver=ctx["admin"])
    disburse_loan(loan=loan, treasurer=ctx["admin"])

    client = _login("admin@chama.co.ke")
    res = client.post(reverse("member-exit", args=[ctx["member1"].email]), {}, format="json")
    assert res.status_code == 400


def test_member_exit_blocked_with_zero_savings(ctx):
    client = _login("admin@chama.co.ke")
    res = client.post(reverse("member-exit", args=[ctx["member2"].email]), {}, format="json")
    assert res.status_code == 400