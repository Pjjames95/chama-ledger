import pytest
from django.urls import reverse
from rest_framework.test import APIClient
from core.models import Group, Membership, SettingsAuditLog


@pytest.fixture
def seeded(db):
    from django.core.management import call_command
    call_command("seed_group")


def _login(email, password="password123"):
    client = APIClient()
    res = client.post(reverse("login"), {"email": email, "password": password}, format="json")
    assert res.status_code == 200
    client.credentials(HTTP_AUTHORIZATION=f"Token {res.data['token']}")
    return client


def test_seed_creates_group_and_memberships(seeded):
    assert Group.objects.count() == 1
    assert Membership.objects.filter(role="admin").count() == 1
    assert Membership.objects.filter(role="member").count() == 2


def test_admin_can_patch_settings_and_log_is_written(seeded):
    client = _login("admin@chama.co.ke")
    res = client.patch(
        reverse("group-settings"),
        {"loan_interest_rate": "12.00", "penalty_rate": "7.50"},
        format="json",
    )
    assert res.status_code == 200
    group = Group.objects.first()
    assert str(group.loan_interest_rate) == "12.00"
    assert str(group.penalty_rate) == "7.50"
    logs = SettingsAuditLog.objects.all()
    assert logs.count() == 2
    field_names = {log.field_name for log in logs}
    assert {"loan_interest_rate", "penalty_rate"} <= field_names


def test_member_cannot_patch_settings(seeded):
    client = _login("member1@chama.co.ke")
    res = client.patch(reverse("group-settings"), {"loan_interest_rate": "99.00"}, format="json")
    assert res.status_code == 403


def test_member_can_read_group(seeded):
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("group"))
    assert res.status_code == 200
    assert res.data["group"]["name"] == "Umoja Chama"
    assert res.data["my_role"] == "member"


def test_admin_sees_audit_logs(seeded):
    client = _login("admin@chama.co.ke")
    client.patch(reverse("group-settings"), {"welfare_fee_minor": 15000}, format="json")
    res = client.get(reverse("group-settings-logs"))
    assert res.status_code == 200
    assert len(res.data) >= 1
    assert res.data[0]["field_name"] == "welfare_fee_minor"


def test_member_cannot_read_audit_logs(seeded):
    client = _login("member1@chama.co.ke")
    res = client.get(reverse("group-settings-logs"))
    assert res.status_code == 403