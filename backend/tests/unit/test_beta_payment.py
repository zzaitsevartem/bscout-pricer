import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from src.config import settings
from src.database import get_db
from src.modules.payment.controller.payment import router
from src.modules.payment.service import yookassa


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/quote?plan=basic"),
        ("POST", "/subscribe"),
        ("POST", "/1/confirm"),
        ("POST", "/webhook"),
    ],
)
async def test_beta_rejects_payment_actions_before_db_and_provider(monkeypatch, method, path):
    def unexpected():
        pytest.fail("Beta payment should not reach the database or provider")

    app = FastAPI()
    app.include_router(router)
    app.dependency_overrides[get_db] = unexpected
    monkeypatch.setattr(settings, "beta_mode", True)
    monkeypatch.setattr(yookassa, "is_configured", unexpected)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as api:
        response = await api.request(method, f"/api/payment{path}", json={"plan": "basic"})

    assert response.status_code == 503
    assert response.json()["detail"]["code"] == "payments_disabled"


async def test_beta_plan_catalog_omits_prices(monkeypatch):
    app = FastAPI()
    app.include_router(router)
    monkeypatch.setattr(settings, "beta_mode", True)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as api:
        response = await api.get("/api/payment/plans")
    assert response.status_code == 200
    assert response.json() == []
