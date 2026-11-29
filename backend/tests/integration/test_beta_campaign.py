import asyncio
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker

from src.modules.auth.model.user import PlanEnum, Subscription, User
from src.modules.auth.service.auth import create_access_token
from src.modules.beta_campaign.model import (
    BetaCampaign,
    BetaCampaignEvent,
    BetaInvitation,
    BetaSeat,
)
from src.modules.beta_campaign.service.beta_campaign_service import (
    BetaCampaignError,
    accept_invitation,
    beta_entitlement,
    campaign_summary,
    create_invitation,
    list_invitations,
    reissue_invitation,
    revoke_beta_access,
    revoke_invitation,
    set_campaign_end,
    validate_invitation,
)
from src.modules.catalog.model.catalog import Brand, Device, PartType, QualityTier
from src.modules.payment.model.payment import Payment
from src.modules.products.model.product import Cluster, Product, StoreOffer
from src.modules.stores.model.store import Store

pytestmark = pytest.mark.integration


def _future(hours: int = 24) -> datetime:
    return datetime.now(timezone.utc) + timedelta(hours=hours)


async def _user(db, email: str, *, verified: bool = True, admin: bool = False) -> User:
    user = User(
        email=email,
        password_hash="unused",
        full_name="Invite Test",
        is_admin=admin,
        email_verified_at=datetime.now(timezone.utc) if verified else None,
    )
    db.add(user)
    await db.flush()
    return user


async def _issue(
    db, email: str, actor_id: int, *, expiry: datetime | None = None
) -> tuple[dict, str]:
    response = await create_invitation(db, email, expiry or _future(), actor_id)
    return response, response["invite_url"].split("#", 1)[1]


async def test_invite_hash_rotation_revocation_and_status(db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    await set_campaign_end(db_session, _future())
    created, old_token = await _issue(db_session, "  Person@Example.com ", admin.id)
    assert created["email"] == "person@example.com"
    assert await validate_invitation(db_session, old_token) is not None
    assert await db_session.scalar(select(BetaInvitation.token_digest)) != old_token

    await revoke_invitation(db_session, created["id"], admin.id)
    assert await validate_invitation(db_session, old_token) is None
    replacement, new_token = await _issue(db_session, "person@example.com", admin.id)
    assert replacement["id"] == created["id"]
    assert new_token != old_token
    assert await validate_invitation(db_session, old_token) is None
    assert await validate_invitation(db_session, new_token) is not None
    listed = await list_invitations(db_session)
    assert listed["capacity"] == 400
    assert listed["accepted_count"] == 0
    assert listed["remaining_count"] == 400
    assert listed["invitations"][0]["status"] == "pending"


async def test_accept_requires_verified_matching_account_and_is_idempotent(db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    unverified = await _user(db_session, "unverified@example.com", verified=False)
    wrong = await _user(db_session, "wrong@example.com")
    await set_campaign_end(db_session, _future())
    invitation, token = await _issue(db_session, owner.email, admin.id)

    with pytest.raises(BetaCampaignError, match="приглашения|email"):
        await accept_invitation(db_session, token, wrong)
    with pytest.raises(BetaCampaignError, match="email"):
        await accept_invitation(db_session, token, unverified)

    deadline = await accept_invitation(db_session, token, owner)
    assert deadline is not None
    assert await accept_invitation(db_session, token, owner) == deadline
    summary = await campaign_summary(db_session)
    assert summary["accepted_count"] == 1
    assert invitation["status"] == "pending"


async def test_access_revoke_keeps_accepted_place_and_reinvite_restores_same_seat(db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    await set_campaign_end(db_session, _future())
    first, first_token = await _issue(db_session, owner.email, admin.id)
    await accept_invitation(db_session, first_token, owner)
    await revoke_beta_access(db_session, first["id"], admin.id)
    assert (await list_invitations(db_session))["invitations"][0]["status"] == "access_revoked"

    replacement = await reissue_invitation(db_session, first["id"], _future(), admin.id)
    token = replacement["invite_url"].split("#", 1)[1]
    await accept_invitation(db_session, token, owner)
    summary = await campaign_summary(db_session)
    assert summary["accepted_count"] == 1
    assert summary["remaining_count"] == 399
    assert (await list_invitations(db_session))["invitations"][0]["status"] == "accepted"


async def test_expired_and_campaign_closed_invites_are_invalid(db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    await set_campaign_end(db_session, _future())
    invitation, expired_token = await _issue(db_session, "expired@example.com", admin.id)
    stored = await db_session.scalar(
        select(BetaInvitation).where(BetaInvitation.seat_id == invitation["id"])
    )
    stored.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    await db_session.flush()
    assert await validate_invitation(db_session, expired_token) is None
    await set_campaign_end(db_session, datetime.now(timezone.utc) - timedelta(seconds=1))
    assert await validate_invitation(db_session, expired_token) is None
    with pytest.raises(BetaCampaignError, match="нельзя открыть"):
        await set_campaign_end(db_session, _future())


async def test_two_sessions_cannot_accept_last_place_twice(db_engine):
    factory = async_sessionmaker(db_engine, expire_on_commit=False)
    async with factory() as setup:
        admin = await _user(setup, "admin@example.com", admin=True)
        first = await _user(setup, "first@example.com")
        second = await _user(setup, "second@example.com")
        await set_campaign_end(setup, _future())
        _, first_token = await _issue(setup, first.email, admin.id)
        _, second_token = await _issue(setup, second.email, admin.id)
        accepted_at = datetime.now(timezone.utc)
        setup.add_all(
            [
                BetaSeat(email=f"seed-{index}@example.com", accepted_at=accepted_at)
                for index in range(399)
            ]
        )
        await setup.commit()
        first_id, second_id = first.id, second.id

    async def attempt(user_id: int, token: str) -> str:
        async with factory() as session:
            user = await session.get(User, user_id)
            try:
                await accept_invitation(session, token, user)
                await session.commit()
                return "accepted"
            except BetaCampaignError as exc:
                await session.rollback()
                return exc.code

    results = await asyncio.gather(attempt(first_id, first_token), attempt(second_id, second_token))
    assert sorted(results) == ["accepted", "campaign_full"]
    async with factory() as session:
        assert (
            await session.scalar(
                select(func.count(BetaSeat.id)).where(BetaSeat.accepted_at.is_not(None))
            )
            == 400
        )
        campaign = await session.get(BetaCampaign, 1)
        assert campaign.capacity == 400


async def test_api_campaign_admin_routes_and_private_preview(client, db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    headers = {"Authorization": f"Bearer {create_access_token(admin.id)}"}
    response = await client.put(
        "/api/admin/beta/campaign",
        headers=headers,
        json={"beta_ends_at": _future().isoformat()},
    )
    assert response.status_code == 200
    assert response.json()["capacity"] == 400

    response = await client.post(
        "/api/admin/beta/invitations",
        headers=headers,
        json={"email": "invitee@example.com", "link_expires_at": _future().isoformat()},
    )
    assert response.status_code == 201
    token = response.json()["invite_url"].split("#", 1)[1]
    preview = await client.post("/api/beta/invitations/preview", json={"invitation_token": token})
    assert preview.status_code == 200
    assert preview.json() == {"valid": True}
    assert "email" not in preview.json()
    listing = await client.get("/api/admin/beta/invitations", headers=headers)
    assert listing.json()["invitations"][0]["email"] == "invitee@example.com"
    assert (await client.get("/api/admin/beta/campaign")).status_code == 403


async def test_issuance_pause_preserves_existing_invites_and_beta_access(client, db_session):
    admin = await _user(db_session, "admin@example.com", admin=True)
    accepted_user = await _user(db_session, "accepted@example.com")
    pending_user = await _user(db_session, "pending@example.com")
    end = _future()
    await set_campaign_end(db_session, end)
    accepted_invite, accepted_token = await _issue(db_session, accepted_user.email, admin.id)
    await accept_invitation(db_session, accepted_token, accepted_user)
    pending_invite, pending_token = await _issue(db_session, pending_user.email, admin.id)

    admin_headers = {"Authorization": f"Bearer {create_access_token(admin.id)}"}
    pause = await client.patch(
        "/api/admin/beta/campaign/issuance",
        headers=admin_headers,
        json={"issuance_paused": True},
    )
    assert pause.status_code == 200
    assert pause.json()["issuance_paused"] is True
    assert datetime.fromisoformat(pause.json()["beta_ends_at"].replace("Z", "+00:00")) == end

    before_failed_issue = {
        "seats": await db_session.scalar(select(func.count(BetaSeat.id))),
        "events": await db_session.scalar(select(func.count(BetaCampaignEvent.id))),
    }
    rejected = await client.post(
        "/api/admin/beta/invitations",
        headers=admin_headers,
        json={"email": "blocked@example.com", "link_expires_at": _future().isoformat()},
    )
    assert rejected.status_code == 409
    assert rejected.json()["detail"]["code"] == "invitation_issuance_paused"
    assert (
        await db_session.scalar(select(func.count(BetaSeat.id))) == before_failed_issue["seats"]
    )
    assert (
        await db_session.scalar(select(func.count(BetaCampaignEvent.id)))
        == before_failed_issue["events"]
    )
    assert (await validate_invitation(db_session, pending_token)) is not None
    assert (await beta_entitlement(db_session, accepted_user.id))["active"] is True

    pending_headers = {"Authorization": f"Bearer {create_access_token(pending_user.id)}"}
    accepted = await client.post(
        "/api/beta/invitations/accept",
        headers=pending_headers,
        json={"invitation_token": pending_token},
    )
    assert accepted.status_code == 200
    assert (await beta_entitlement(db_session, pending_user.id))["active"] is True
    assert (await db_session.get(BetaSeat, accepted_invite["id"])).accepted_at is not None
    assert (await db_session.get(BetaSeat, pending_invite["id"])).accepted_at is not None

    resume = await client.patch(
        "/api/admin/beta/campaign/issuance",
        headers=admin_headers,
        json={"issuance_paused": False},
    )
    assert resume.status_code == 200
    assert resume.json()["issuance_paused"] is False
    resumed = await client.post(
        "/api/admin/beta/invitations",
        headers=admin_headers,
        json={"email": "resumed@example.com", "link_expires_at": _future().isoformat()},
    )
    assert resumed.status_code == 201
    assert datetime.fromisoformat(resumed.json()["beta_ends_at"].replace("Z", "+00:00")) == end


async def test_beta_registration_requires_and_validates_invitation(client, db_session, monkeypatch):
    from src.config import settings

    admin = await _user(db_session, "admin@example.com", admin=True)
    await set_campaign_end(db_session, _future())
    _, token = await _issue(db_session, "invited@example.com", admin.id)
    monkeypatch.setattr(settings, "beta_mode", True)
    monkeypatch.setattr(settings, "mail_backend", "console")
    payload = {
        "email": "invited@example.com",
        "username": "invited-user",
        "password": "long-secure-password",
        "full_name": "Invited User",
    }
    no_token = await client.post("/api/auth/register", json=payload)
    assert no_token.status_code == 403
    wrong_email = await client.post(
        "/api/auth/register",
        json={**payload, "email": "other@example.com", "invitation_token": token},
    )
    assert wrong_email.status_code == 403
    registered = await client.post(
        "/api/auth/register", json={**payload, "invitation_token": token}
    )
    assert registered.status_code == 201
    monkeypatch.setattr(settings, "beta_mode", False)
    regular = await client.post(
        "/api/auth/register",
        json={**payload, "email": "regular@example.com", "username": "regular-user"},
    )
    assert regular.status_code == 201


async def test_advanced_benefit_snapshot_survives_email_change_and_expiry(db_session):
    from src.middleware.subscription_guard import get_current_plan

    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    end = _future()
    await set_campaign_end(db_session, end)
    _, token = await _issue(db_session, owner.email, admin.id)
    await accept_invitation(db_session, token, owner)

    seat = await db_session.scalar(select(BetaSeat).where(BetaSeat.accepted_user_id == owner.id))
    snapshot = (
        seat.benefits_version,
        seat.first_payment_discount_percent,
        seat.gift_month_after_payments,
    )
    owner.email = "changed@example.com"
    await db_session.flush()
    assert await get_current_plan(db_session, owner.id) == PlanEnum.advanced
    assert (await beta_entitlement(db_session, owner.id))["active"] is True

    await set_campaign_end(db_session, datetime.now(timezone.utc) + timedelta(seconds=1))
    await set_campaign_end(db_session, datetime.now(timezone.utc) - timedelta(seconds=1))
    expired = await beta_entitlement(db_session, owner.id)
    assert expired["active"] is False
    assert (
        expired["benefits_version"],
        expired["first_payment_discount_percent"],
        expired["gift_month_after_payments"],
    ) == snapshot == ("advanced-beta-v1", 70, 11)
    assert await get_current_plan(db_session, owner.id) is None


async def test_beta_does_not_create_subscription_and_paid_access_survives_expiry(db_session):
    from src.middleware.subscription_guard import get_current_plan

    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    await set_campaign_end(db_session, _future())
    _, token = await _issue(db_session, owner.email, admin.id)
    await accept_invitation(db_session, token, owner)
    assert await db_session.scalar(
        select(func.count(Subscription.id)).where(Subscription.user_id == owner.id)
    ) == 0

    await set_campaign_end(db_session, datetime.now(timezone.utc) + timedelta(seconds=1))
    await set_campaign_end(db_session, datetime.now(timezone.utc) - timedelta(seconds=1))
    owner_sub = Subscription(
        user_id=owner.id,
        plan=PlanEnum.basic,
        start_date=datetime.now(timezone.utc) - timedelta(days=1),
        end_date=datetime.now(timezone.utc) + timedelta(days=1),
        is_active=True,
    )
    db_session.add(owner_sub)
    await db_session.flush()
    assert await get_current_plan(db_session, owner.id) == PlanEnum.basic


async def test_paid_advanced_remains_authoritative_during_beta(client, db_session):
    from src.middleware.subscription_guard import get_current_plan, tracked_products_limit_for

    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    now = datetime.now(timezone.utc)
    db_session.add(
        Subscription(
            user_id=owner.id,
            plan=PlanEnum.advanced,
            start_date=now - timedelta(days=1),
            end_date=now + timedelta(days=29),
            is_active=True,
        )
    )
    await set_campaign_end(db_session, _future())
    _, token = await _issue(db_session, owner.email, admin.id)
    await accept_invitation(db_session, token, owner)
    await db_session.commit()

    assert await get_current_plan(db_session, owner.id) == PlanEnum.advanced
    assert await tracked_products_limit_for(db_session, owner.id) == 15
    access = (
        await client.get(
            "/api/users/me/access",
            headers={"Authorization": f"Bearer {create_access_token(owner.id)}"},
        )
    ).json()
    assert access["effective_plan"] == "advanced"
    assert access["access_source"] == "subscription"
    assert await db_session.scalar(
        select(func.count(Subscription.id)).where(Subscription.user_id == owner.id)
    ) == 1
    assert await db_session.scalar(
        select(func.count(Payment.id)).where(Payment.user_id == owner.id)
    ) == 0


async def test_beta_routes_grant_search_comparison_tracking_and_export_without_billing(
    client, db_session
):
    admin = await _user(db_session, "admin@example.com", admin=True)
    owner = await _user(db_session, "owner@example.com")
    await set_campaign_end(db_session, _future())
    _, token = await _issue(db_session, owner.email, admin.id)
    await accept_invitation(db_session, token, owner)

    brand = Brand(name="Apple", slug="apple")
    db_session.add(brand)
    await db_session.flush()
    device = Device(brand_id=brand.id, name="iPhone 13", model_key="apple-iphone-13")
    part_type = PartType(code="display", name_ru="Дисплей")
    db_session.add_all([device, part_type])
    await db_session.flush()
    tier = QualityTier(code="copy", name_ru="Копия", rank=10)
    db_session.add(tier)
    await db_session.flush()
    cluster = Cluster(device_id=device.id, part_type_id=part_type.id, offers_count=0)
    db_session.add(cluster)
    await db_session.flush()
    product = Product(
        cluster_id=cluster.id,
        quality_tier_id=tier.id,
        brand_id=brand.id,
        canonical_key="apple-iphone-13|display|beta-test",
        canonical_name="Дисплей iPhone 13 для beta-test",
    )
    db_session.add(product)
    await db_session.flush()
    stores = [
        Store(name=f"Store {slug}", slug=slug, website_url=f"https://{slug}.example.com")
        for slug in ("beta-store-a", "beta-store-b")
    ]
    db_session.add_all(stores)
    await db_session.flush()
    db_session.add_all(
        [
            StoreOffer(
                store_id=store.id,
                product_id=product.id,
                source_sku=f"beta-{index}",
                title=f"Offer beta-{index}",
                normalized_title=f"offer beta-{index}",
                price_retail=Decimal(price),
                price_old=None,
                stock_status="in_stock",
                url=f"https://{store.slug}.example.com/beta-{index}",
                is_active=True,
                match_status="auto",
            )
            for index, (store, price) in enumerate(zip(stores, ("4200.00", "5000.00")))
        ]
    )
    await db_session.commit()
    headers = {"Authorization": f"Bearer {create_access_token(owner.id)}"}

    access = (await client.get("/api/users/me/access", headers=headers)).json()
    assert access["effective_plan"] == "advanced"
    assert access["access_source"] == "beta"
    assert access["beta"] == {
        "active": True,
        "beta_ends_at": access["beta"]["beta_ends_at"],
        "benefits_version": "advanced-beta-v1",
        "first_payment_discount_percent": 70,
        "gift_month_after_payments": 11,
    }
    assert (await client.get("/api/products?q=screen", headers=headers)).status_code == 200
    comparison = await client.get(f"/api/products/catalog/{product.id}", headers=headers)
    assert comparison.status_code == 200, comparison.text
    assert len(comparison.json()["offers"]) == 2
    tracked = await client.post(
        "/api/tracking", json={"productId": product.id}, headers=headers
    )
    assert tracked.status_code == 201, tracked.text
    listed = await client.get("/api/tracking", headers=headers)
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert (await client.get("/api/export/catalog.csv", headers=headers)).status_code == 200
    assert await db_session.scalar(
        select(func.count(Subscription.id)).where(Subscription.user_id == owner.id)
    ) == 0
    assert await db_session.scalar(
        select(func.count(Payment.id)).where(Payment.user_id == owner.id)
    ) == 0

    await set_campaign_end(db_session, datetime.now(timezone.utc) + timedelta(seconds=1))
    await set_campaign_end(db_session, datetime.now(timezone.utc) - timedelta(seconds=1))
    expired_access = (await client.get("/api/users/me/access", headers=headers)).json()
    assert expired_access["effective_plan"] is None
    assert expired_access["beta"]["active"] is False
    assert expired_access["beta"]["benefits_version"] == "advanced-beta-v1"
    assert (await client.get("/api/products?q=screen", headers=headers)).status_code == 403
    assert (await client.get("/api/products/catalog", headers=headers)).status_code == 403
    assert (await client.get("/api/tracking", headers=headers)).status_code == 403
    assert (await client.get("/api/export/catalog.csv", headers=headers)).status_code == 403
