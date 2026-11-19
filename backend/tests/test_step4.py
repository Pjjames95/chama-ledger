import pytest
from django.core.management import call_command
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient
from django.urls import reverse
from unittest.mock import patch

from core.models import Group, PendingStkRequest, JournalEntry
from core.mpesa import handle_callback
from core.balances import member_savings_minor

User = get_user_model()


@pytest.fixture
def ctx(db):
    call_command("seed_group")
    return {
        "group": Group.objects.first(),
        "admin": User.objects.get(email="admin@chama.co.ke"),
        "member": User.objects.get(email="member1@chama.co.ke"),
    }


def _login(email, password="password123"):
    c = APIClient()
    r = c.post(reverse("login"), {"email": email, "password": password}, format="json")
    c.credentials(HTTP_AUTHORIZATION=f"Token {r.data['token']}")
    return c


def test_callback_success_writes_journal(ctx):
    g, m = ctx["group"], ctx["member"]
    req = PendingStkRequest.objects.create(
        group=g, member=m, entry_type="share", amount_minor=200000,
        phone_number="254712000002", checkout_request_id="ws_CO_TEST_1",
        created_by=ctx["admin"],
    )
    payload = {
        "Body": {"stkCallback": {
            "CheckoutRequestID": "ws_CO_TEST_1",
            "ResultCode": 0, "ResultDesc": "OK",
            "CallbackMetadata": {"Item": [
                {"Name": "MpesaReceiptNumber", "Value": "RECEIPT123"},
            ]},
        }}
    }
    status, msg = handle_callback(payload)
    assert status == "success"
    req.refresh_from_db()
    assert req.status == "success"
    assert req.journal_entry is not None
    assert member_savings_minor(g, m) == 200000


def test_callback_failure_does_not_write_journal(ctx):
    req = PendingStkRequest.objects.create(
        group=ctx["group"], member=ctx["member"], entry_type="share",
        amount_minor=100000, phone_number="254712000002",
        checkout_request_id="ws_CO_TEST_2", created_by=ctx["admin"],
    )
    status, _ = handle_callback({"Body": {"stkCallback": {
        "CheckoutRequestID": "ws_CO_TEST_2",
        "ResultCode": 1032, "ResultDesc": "User cancelled",
    }}})
    assert status == "failed"
    req.refresh_from_db()
    assert req.status == "failed"
    assert JournalEntry.objects.count() == 0


def test_duplicate_callback_is_idempotent(ctx):
    req = PendingStkRequest.objects.create(
        group=ctx["group"], member=ctx["member"], entry_type="share",
        amount_minor=200000, phone_number="254712000002",
        checkout_request_id="ws_CO_TEST_3", created_by=ctx["admin"],
    )
    payload = {"Body": {"stkCallback": {
        "CheckoutRequestID": "ws_CO_TEST_3", "ResultCode": 0, "ResultDesc": "OK",
        "CallbackMetadata": {"Item": [{"Name": "MpesaReceiptNumber", "Value": "RECEIPT456"}]},
    }}}
    handle_callback(payload)
    status, _ = handle_callback(payload)
    assert status == "duplicate"
    assert JournalEntry.objects.count() == 1