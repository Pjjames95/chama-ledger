import pytest
from django.core.management import call_command
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse

from core.models import Group, JournalEntry
from core.balances import member_savings_minor, group_cash_on_hand_minor

User = get_user_model()


@pytest.fixture
def ctx(db):
    call_command("seed_group")
    group = Group.objects.first()
    return {
        "group": group,
        "admin": User.objects.get(email="admin@chama.co.ke"),
        "member1": User.objects.get(email="member1@chama.co.ke"),
        "member2": User.objects.get(email="member2@chama.co.ke"),
    }


def _login(email, password="password123"):
    client = APIClient()
    res = client.post(reverse("login"), {"email": email, "password": password}, format="json")
    client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
    return client


# --- Cash contribution happy path ---
def test_admin_records_cash_share(ctx):
    client = _login("admin@chama.co.ke")
    res = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    assert res.status_code == 201
    assert res.data["entry_type"] == "share"
    assert res.data["amount_minor"] == 200000
    assert res.data["status"] == "confirmed"
    assert member_savings_minor(ctx["group"], ctx["member1"]) == 200000


def test_admin_records_cash_mchezo_as_negative(ctx):
    client = _login("admin@chama.co.ke")
    res = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "mchezo", "amount_minor": 500000},
        format="json",
    )
    assert res.status_code == 201
    assert res.data["amount_minor"] == -500000


# --- Permissions ---
def test_member_cannot_record_cash(ctx):
    client = _login("member1@chama.co.ke")
    res = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    assert res.status_code == 403


def test_cannot_record_for_non_member(ctx):
    client = _login("admin@chama.co.ke")
    res = client.post(
        reverse("contribution-cash"),
        {"member_email": "nobody@example.com", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    assert res.status_code == 400


def test_cannot_record_for_member_of_other_group(ctx):
    other = User.objects.create_user(email="outsider@example.com", password="x", full_name="Outsider")
    client = _login("admin@chama.co.ke")
    res = client.post(
        reverse("contribution-cash"),
        {"member_email": other.email, "entry_type": "share", "amount_minor": 1000},
        format="json",
    )
    assert res.status_code == 400


# --- Void ---
def test_void_reverses_entry(ctx):
    client = _login("admin@chama.co.ke")
    create = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    entry_id = create.data["id"]
    void = client.post(
        reverse("contribution-void", args=[entry_id]),
        {"reason": "recorded twice"},
        format="json",
    )
    assert void.status_code == 201
    assert void.data["amount_minor"] == -200000
    assert void.data["entry_type"] == "reversal"
    assert member_savings_minor(ctx["group"], ctx["member1"]) == 0


def test_cannot_void_twice(ctx):
    client = _login("admin@chama.co.ke")
    create = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    entry_id = create.data["id"]
    client.post(reverse("contribution-void", args=[entry_id]), {}, format="json")
    second = client.post(reverse("contribution-void", args=[entry_id]), {}, format="json")
    assert second.status_code == 400


def test_member_cannot_void(ctx):
    client = _login("admin@chama.co.ke")
    create = client.post(
        reverse("contribution-cash"),
        {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000},
        format="json",
    )
    entry_id = create.data["id"]
    client = _login("member1@chama.co.ke")
    res = client.post(reverse("contribution-void", args=[entry_id]), {}, format="json")
    assert res.status_code == 403


# --- List and filters ---
def test_list_filters_by_member(ctx):
    admin = _login("admin@chama.co.ke")
    admin.post(reverse("contribution-cash"), {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 100000}, format="json")
    admin.post(reverse("contribution-cash"), {"member_email": "member2@chama.co.ke", "entry_type": "welfare", "amount_minor": 5000}, format="json")

    res = admin.get(reverse("contribution-list") + "?member=member1@chama.co.ke")
    assert res.status_code == 200
    assert len(res.data) == 1
    assert res.data[0]["member_email"] == "member1@chama.co.ke"


def test_member_sees_only_own_contributions_via_mine(ctx):
    admin = _login("admin@chama.co.ke")
    admin.post(reverse("contribution-cash"), {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 100000}, format="json")
    admin.post(reverse("contribution-cash"), {"member_email": "member2@chama.co.ke", "entry_type": "share", "amount_minor": 100000}, format="json")

    client = _login("member1@chama.co.ke")
    res = client.get(reverse("contribution-mine"))
    assert res.status_code == 200
    assert len(res.data) == 1
    assert res.data[0]["member_email"] == "member1@chama.co.ke"


# --- Activity feed ---
def test_activity_feed_returns_latest(ctx):
    admin = _login("admin@chama.co.ke")
    for i in range(3):
        admin.post(reverse("contribution-cash"), {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 1000 * (i + 1)}, format="json")

    client = _login("member1@chama.co.ke")
    res = client.get(reverse("activity-feed") + "?limit=2")
    assert res.status_code == 200
    assert len(res.data) == 2


# --- Group totals sanity ---
def test_cash_on_hand_reflects_contributions(ctx):
    admin = _login("admin@chama.co.ke")
    admin.post(reverse("contribution-cash"), {"member_email": "member1@chama.co.ke", "entry_type": "share", "amount_minor": 200000}, format="json")
    admin.post(reverse("contribution-cash"), {"member_email": "member2@chama.co.ke", "entry_type": "welfare", "amount_minor": 10000}, format="json")
    assert group_cash_on_hand_minor(ctx["group"]) == 210000