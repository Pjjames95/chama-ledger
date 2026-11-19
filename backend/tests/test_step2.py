import pytest
from django.core.management import call_command
from django.core.exceptions import ValidationError
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse

from core.models import Group, JournalEntry
from core.journal import write_entry
from core.balances import (
    member_balance_minor, member_savings_minor,
    group_cash_on_hand_minor, group_outstanding_loans_minor,
)

User = get_user_model()


@pytest.fixture
def ctx(db):
    call_command("seed_group")
    group = Group.objects.first()
    admin = User.objects.get(email="admin@chama.co.ke")
    member = User.objects.get(email="member1@chama.co.ke")
    return {"group": group, "admin": admin, "member": member}


def _login(email, password="password123"):
    client = APIClient()
    res = client.post(reverse("login"), {"email": email, "password": password}, format="json")
    client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
    return client


# --- Immutability ---
def test_journal_entry_cannot_be_updated(ctx):
    entry = write_entry(
        group=ctx["group"], member=ctx["member"],
        entry_type=JournalEntry.TYPE_SHARE, amount_minor=200000,
        created_by=ctx["admin"],
    )
    entry.amount_minor = 999
    with pytest.raises(ValueError):
        entry.save()


def test_journal_entry_cannot_be_deleted(ctx):
    entry = write_entry(
        group=ctx["group"], member=ctx["member"],
        entry_type=JournalEntry.TYPE_SHARE, amount_minor=200000,
        created_by=ctx["admin"],
    )
    with pytest.raises(ValueError):
        entry.delete()


def test_zero_amount_rejected(ctx):
    with pytest.raises((ValueError, ValidationError)):
        write_entry(
            group=ctx["group"], member=ctx["member"],
            entry_type=JournalEntry.TYPE_SHARE, amount_minor=0,
            created_by=ctx["admin"],
        )


# --- Sign convention ---
def test_signing_shares_positive_loans_negative(ctx):
    share = write_entry(
        group=ctx["group"], member=ctx["member"],
        entry_type=JournalEntry.TYPE_SHARE, amount_minor=200000,
        created_by=ctx["admin"],
    )
    disbursed = write_entry(
        group=ctx["group"], member=ctx["member"],
        entry_type=JournalEntry.TYPE_LOAN_DISBURSEMENT, amount_minor=500000,
        created_by=ctx["admin"],
    )
    assert share.amount_minor == 200000
    assert disbursed.amount_minor == -500000


# --- Balances ---
def test_member_balances_derive_correctly(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE,    amount_minor=300000, created_by=a)
    write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_WELFARE,  amount_minor= 10000, created_by=a)
    write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_LOAN_DISBURSEMENT, amount_minor=200000, created_by=a)
    write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_LOAN_REPAYMENT,    amount_minor= 50000, created_by=a)

    assert member_savings_minor(g, m) == 310000
    assert member_balance_minor(g, m) == 310000 + 50000 - 200000   # 160000
    assert group_cash_on_hand_minor(g) == 300000 + 10000 - 200000 + 50000
    assert group_outstanding_loans_minor(g) == 150000


# --- Reversal ---
def test_reversal_creates_opposite_entry_and_marks_original(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    original = write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE, amount_minor=100000, created_by=a)
    reversal = write_entry(
        group=g, member=m, entry_type=JournalEntry.TYPE_REVERSAL,
        amount_minor=abs(original.amount_minor), reversal_of=original,
        method=JournalEntry.METHOD_SYSTEM, created_by=a,
    )
    original.refresh_from_db()
    assert reversal.amount_minor == -100000
    assert original.status == JournalEntry.STATUS_REVERSED
    assert member_savings_minor(g, m) == 0


def test_cannot_reverse_twice(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    original = write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE, amount_minor=100000, created_by=a)
    write_entry(
        group=g, member=m, entry_type=JournalEntry.TYPE_REVERSAL,
        amount_minor=abs(original.amount_minor), reversal_of=original,
        method=JournalEntry.METHOD_SYSTEM, created_by=a,
    )
    with pytest.raises(ValidationError):
        write_entry(
            group=g, member=m, entry_type=JournalEntry.TYPE_REVERSAL,
            amount_minor=abs(original.amount_minor), reversal_of=original,
            method=JournalEntry.METHOD_SYSTEM, created_by=a,
        )


# --- Endpoints ---
def test_journal_list_endpoint(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE, amount_minor=100000, created_by=a)
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("journal-list"))
    assert res.status_code == 200
    assert len(res.data) == 1
    assert res.data[0]["entry_type"] == "share"


def test_member_cannot_reverse(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    entry = write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE, amount_minor=100000, created_by=a)
    client = _login("member1@chama.co.ke")
    res = client.post(reverse("journal-reverse", args=[entry.id]), {}, format="json")
    assert res.status_code == 403


def test_admin_reversal_endpoint(ctx):
    g, m, a = ctx["group"], ctx["member"], ctx["admin"]
    entry = write_entry(group=g, member=m, entry_type=JournalEntry.TYPE_SHARE, amount_minor=100000, created_by=a)
    client = _login("admin@chama.co.ke")
    res = client.post(reverse("journal-reverse", args=[entry.id]), {"notes": "wrong amount"}, format="json")
    assert res.status_code == 201
    assert res.data["amount_minor"] == -100000