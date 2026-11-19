import pytest
from django.urls import reverse
from rest_framework.test import APIClient
from rest_framework import status
from core.money import to_minor_units, to_display_string


# --- Money helper tests (acceptance check #4) ---
def test_money_round_trip():
    assert to_minor_units("1,250.00") == 125000
    assert to_display_string(125000) == "1,250.00"
    assert to_minor_units("100") == 10000
    assert to_display_string(10000) == "100.00"
    assert to_minor_units("0.50") == 50
    assert to_display_string(50) == "0.50"


def test_money_rejects_bad_input():
    with pytest.raises(ValueError):
        to_minor_units("abc")
    with pytest.raises(ValueError):
        to_minor_units("")


# --- Auth flow tests (acceptance check #2) ---
@pytest.mark.django_db
def test_register_login_and_protected_route():
    client = APIClient()

    # Register
    reg = client.post(reverse("register"), {
        "email": "treasurer@chama.co.ke",
        "full_name": "Treasurer One",
        "phone_number": "254712345678",
        "password": "securepass123",
    }, format="json")
    assert reg.status_code == status.HTTP_201_CREATED
    token = reg.data["token"]
    assert token

    # Login with same credentials
    login = client.post(reverse("login"), {
        "email": "treasurer@chama.co.ke",
        "password": "securepass123",
    }, format="json")
    assert login.status_code == status.HTTP_200_OK
    assert login.data["token"] == token

    # Protected route: logout requires auth
    client.credentials(HTTP_AUTHORIZATION=f"Token {token}")
    logout = client.post(reverse("logout"))
    assert logout.status_code == status.HTTP_204_NO_CONTENT

    # Token invalidated — logout again should fail (401)
    again = client.post(reverse("logout"))
    assert again.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
def test_unauthenticated_protected_route_returns_401():
    client = APIClient()
    res = client.post(reverse("logout"))
    assert res.status_code == status.HTTP_401_UNAUTHORIZED


@pytest.mark.django_db
def test_duplicate_email_rejected():
    client = APIClient()
    payload = {"email": "dup@chama.co.ke", "full_name": "A", "password": "pass1234"}
    client.post(reverse("register"), payload, format="json")
    res = client.post(reverse("register"), payload, format="json")
    assert res.status_code == status.HTTP_400_BAD_REQUEST