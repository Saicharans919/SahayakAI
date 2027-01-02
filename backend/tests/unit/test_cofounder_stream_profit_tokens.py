"""The stream's server-verified profit tuple never silently coerces mixed tokens."""
from decimal import Decimal

import pytest

from app.services.cofounder.streaming import _profit_values


@pytest.mark.parametrize(("message", "price", "cost", "units"), [
    ("selling price ₹10 cost ₹5 20 packs", "10", "5", 20),
    ("ధర ₹౧౦ ఖర్చు ₹౫ ౨౦ ప్యాకెట్లు", "10", "5", 20),
    ("कीमत ₹१० लागत ₹५ २० पैकेट", "10", "5", 20),
    ("price ₹1,000.25 cost ₹500 20 packs", "1000.25", "500", 20),
    ("selling price ₹10 cost ₹0 20 packs", "10", "0", 20),
    ("Kurnool PIN 518001 price ₹10 cost ₹5 20 packs", "10", "5", 20),
    ("రోజుకు 80 కప్పుల టీ, ఒక కప్పు ₹10కి అమ్మితే, ఒక కప్పు ఖర్చు ₹4 అయితే రోజుకు ఎంత లాభం వస్తుంది?",
     "10", "4", 80),
    ("రోజుకు ౮౦ కప్పుల టీ, ఒక కప్పు ₹౧౦కి అమ్మితే, ఒక కప్పు ఖర్చు ₹౪ అయితే రోజుకు ఎంత లాభం వస్తుంది?",
     "10", "4", 80),
])
def test_exact_role_bound_profit_accepts_supported_original_scripts(message, price, cost, units):
    assert _profit_values(message) == (Decimal(price), Decimal(cost), units)


@pytest.mark.parametrize("message", [
    "price ₹३0 cost ₹5 20 packs",
    "price ₹10 cost ₹౫5 20 packs",
    "price ₹10 cost ₹5 ౨0 packs",
    "price ₹10.123 cost ₹5 20 packs",
    "price ₹1,00 cost ₹5 20 packs",
    "price ₹10..5 cost ₹5 20 packs",
    "price ₹10 cost ₹5 20.0 packs",
    "price ₹10 cost ₹5 1,000 packs",
    "price ₹10 cost ₹5 20 packs price ₹12",
    "price ₹10 cost ₹5 20 packs cost ₹6",
    "price ₹10 cost ₹5 20 packs 40 units",
    "price ₹0 cost ₹5 20 packs",
    "price ₹10 cost ₹5 0 packs",
    "price ₹10 20 packs",
    "price ₹10 cost ₹5",
    "రోజుకు 8౦ కప్పుల టీ, ఒక కప్పు ₹10కి అమ్మితే, ఒక కప్పు ఖర్చు ₹4 అయితే రోజుకు ఎంత లాభం వస్తుంది?",
])
def test_ambiguous_or_incomplete_profit_tokens_never_supply_trusted_tuple(message):
    assert _profit_values(message) is None
