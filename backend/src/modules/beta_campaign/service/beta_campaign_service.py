import hashlib
import secrets
from datetime import datetime, timezone

from fastapi import status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from src.config import settings
from src.modules.auth.model.user import User
from src.modules.beta_campaign.model import (
    BetaCampaign,
    BetaCampaignEvent,
    BetaInvitation,
    BetaSeat,
)

CAPACITY = 400
BENEFITS_VERSION = "advanced-beta-v1"
FIRST_PAYMENT_DISCOUNT_PERCENT = 70
GIFT_MONTH_AFTER_PAYMENTS = 11


class BetaCampaignError(Exception):
    def __init__(self, code: str, detail: str, status_code: int = status.HTTP_409_CONFLICT):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.status_code = status_code

    def as_detail(self) -> dict[str, str]:
        return {"code": self.code, "message": self.detail}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    return email.strip().casefold()


def _digest(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


async def _campaign(db: AsyncSession, *, lock: bool = False) -> BetaCampaign:
    await db.execute(
        insert(BetaCampaign)
        .values(id=1, capacity=CAPACITY, issuance_paused=False)
        .on_conflict_do_nothing(index_elements=[BetaCampaign.id])
    )
    query = select(BetaCampaign).where(BetaCampaign.id == 1)
    if lock:
        query = query.with_for_update()
    return (await db.scalars(query)).one()


async def _accepted_count(db: AsyncSession) -> int:
    return int(
        await db.scalar(select(func.count(BetaSeat.id)).where(BetaSeat.accepted_at.is_not(None)))
        or 0
    )


async def campaign_summary(db: AsyncSession) -> dict:
    campaign = await _campaign(db)
    accepted_count = await _accepted_count(db)
    return {
        "capacity": campaign.capacity,
        "accepted_count": accepted_count,
        "remaining_count": max(0, campaign.capacity - accepted_count),
        "beta_ends_at": campaign.beta_ends_at,
        "issuance_paused": campaign.issuance_paused,
    }


async def beta_entitlement(db: AsyncSession, user_id: int) -> dict:
    seat = await db.scalar(
        select(BetaSeat)
        .where(BetaSeat.accepted_user_id == user_id, BetaSeat.accepted_at.is_not(None))
        .order_by(BetaSeat.accepted_at, BetaSeat.id)
        .limit(1)
    )
    campaign = await _campaign(db)
    active = bool(
        seat is not None
        and seat.access_revoked_at is None
        and campaign.beta_ends_at is not None
        and _utc(campaign.beta_ends_at) > _now()
    )
    return {
        "active": active,
        "beta_ends_at": campaign.beta_ends_at,
        "benefits_version": seat.benefits_version if seat else None,
        "first_payment_discount_percent": seat.first_payment_discount_percent if seat else None,
        "gift_month_after_payments": seat.gift_month_after_payments if seat else None,
    }


async def set_campaign_end(db: AsyncSession, beta_ends_at: datetime | None) -> dict:
    campaign = await _campaign(db, lock=True)
    if campaign.beta_ends_at is not None and _utc(campaign.beta_ends_at) <= _now():
        raise BetaCampaignError("campaign_closed", "Окончившуюся кампанию нельзя открыть повторно.")
    if beta_ends_at is not None:
        beta_ends_at = _utc(beta_ends_at)
    campaign.beta_ends_at = beta_ends_at
    return await campaign_summary(db)


async def set_issuance_paused(db: AsyncSession, issuance_paused: bool) -> dict:
    campaign = await _campaign(db, lock=True)
    campaign.issuance_paused = issuance_paused
    return await campaign_summary(db)


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise BetaCampaignError("timezone_required", "Укажите дату и время с часовым поясом UTC.")
    return value.astimezone(timezone.utc)


async def _check_campaign_open(db: AsyncSession, *, lock: bool = False) -> BetaCampaign:
    campaign = await _campaign(db, lock=lock)
    if campaign.beta_ends_at is None:
        raise BetaCampaignError("campaign_not_configured", "Сначала задайте дату окончания беты.")
    if _utc(campaign.beta_ends_at) <= _now():
        raise BetaCampaignError("campaign_closed", "Кампания уже завершена.")
    return campaign


def _check_issuance_unpaused(campaign: BetaCampaign) -> None:
    if campaign.issuance_paused:
        raise BetaCampaignError(
            "invitation_issuance_paused", "Выдача новых приглашений приостановлена."
        )


def _check_expiry(expires_at: datetime) -> datetime:
    expires_at = _utc(expires_at)
    if expires_at <= _now():
        raise BetaCampaignError(
            "link_expiry_invalid", "Срок действия ссылки должен быть в будущем."
        )
    return expires_at


def _event(
    seat_id: int,
    event_type: str,
    actor_user_id: int | None = None,
    invitation_id: int | None = None,
) -> BetaCampaignEvent:
    return BetaCampaignEvent(
        seat_id=seat_id,
        event_type=event_type,
        actor_user_id=actor_user_id,
        invitation_id=invitation_id,
    )


def _new_token() -> str:
    return secrets.token_urlsafe(32)


async def _latest_invitation(db: AsyncSession, seat_id: int) -> BetaInvitation | None:
    return await db.scalar(
        select(BetaInvitation)
        .where(BetaInvitation.seat_id == seat_id)
        .order_by(BetaInvitation.created_at.desc(), BetaInvitation.id.desc())
        .limit(1)
    )


async def create_invitation(
    db: AsyncSession,
    email: str,
    link_expires_at: datetime,
    actor_user_id: int,
) -> dict:
    campaign = await _check_campaign_open(db, lock=True)
    _check_issuance_unpaused(campaign)
    expiry = _check_expiry(link_expires_at)
    normalized = normalize_email(email)
    seat = await db.scalar(select(BetaSeat).where(BetaSeat.email == normalized).with_for_update())
    if seat is None:
        seat = BetaSeat(email=normalized)
        db.add(seat)
        await db.flush()
    else:
        latest = await _latest_invitation(db, seat.id)
        if seat.accepted_at is not None and seat.access_revoked_at is None:
            raise BetaCampaignError("already_accepted", "Это приглашение уже принято.")
        if latest is not None and latest.revoked_at is None and latest.accepted_at is None:
            if _utc(latest.expires_at) > _now():
                raise BetaCampaignError(
                    "active_invitation_exists", "Для этого email уже есть действующая ссылка."
                )

    token = _new_token()
    invitation = BetaInvitation(
        seat_id=seat.id,
        token_digest=_digest(token),
        expires_at=expiry,
        created_by=actor_user_id,
    )
    db.add(invitation)
    await db.flush()
    db.add(_event(seat.id, "issued", actor_user_id, invitation.id))
    return {
        "id": seat.id,
        "email": seat.email,
        "invite_url": f"{settings.frontend_base_url.rstrip('/')}/invite#{token}",
        "link_expires_at": invitation.expires_at,
        "beta_ends_at": campaign.beta_ends_at,
        "status": "pending",
    }


async def revoke_invitation(db: AsyncSession, seat_id: int, actor_user_id: int) -> dict:
    seat = await db.scalar(select(BetaSeat).where(BetaSeat.id == seat_id).with_for_update())
    if seat is None:
        raise BetaCampaignError(
            "invitation_not_found", "Приглашение не найдено.", status.HTTP_404_NOT_FOUND
        )
    invitation = await _latest_invitation(db, seat.id)
    if invitation is None or invitation.accepted_at is not None:
        raise BetaCampaignError("invitation_not_revokeable", "Нет непогашенной ссылки для отзыва.")
    if invitation.revoked_at is None:
        invitation.revoked_at = _now()
        db.add(_event(seat.id, "link_revoked", actor_user_id, invitation.id))
    return {"id": seat.id, "status": "revoked"}


async def reissue_invitation(
    db: AsyncSession,
    seat_id: int,
    link_expires_at: datetime,
    actor_user_id: int,
) -> dict:
    campaign = await _check_campaign_open(db, lock=True)
    _check_issuance_unpaused(campaign)
    expiry = _check_expiry(link_expires_at)
    seat = await db.scalar(select(BetaSeat).where(BetaSeat.id == seat_id).with_for_update())
    if seat is None:
        raise BetaCampaignError(
            "invitation_not_found", "Приглашение не найдено.", status.HTTP_404_NOT_FOUND
        )
    if seat.accepted_at is not None and seat.access_revoked_at is None:
        raise BetaCampaignError("already_accepted", "Принятое приглашение нельзя перевыпустить.")
    previous = await _latest_invitation(db, seat.id)
    if previous is not None and previous.revoked_at is None and previous.accepted_at is None:
        previous.revoked_at = _now()
    token = _new_token()
    invitation = BetaInvitation(
        seat_id=seat.id,
        token_digest=_digest(token),
        expires_at=expiry,
        created_by=actor_user_id,
    )
    db.add(invitation)
    await db.flush()
    db.add(_event(seat.id, "link_reissued", actor_user_id, invitation.id))
    return {
        "id": seat.id,
        "email": seat.email,
        "invite_url": f"{settings.frontend_base_url.rstrip('/')}/invite#{token}",
        "link_expires_at": invitation.expires_at,
        "beta_ends_at": campaign.beta_ends_at,
        "status": "access_revoked" if seat.access_revoked_at else "pending",
    }


async def revoke_beta_access(db: AsyncSession, seat_id: int, actor_user_id: int) -> dict:
    seat = await db.scalar(select(BetaSeat).where(BetaSeat.id == seat_id).with_for_update())
    if seat is None:
        raise BetaCampaignError(
            "invitation_not_found", "Приглашение не найдено.", status.HTTP_404_NOT_FOUND
        )
    if seat.accepted_at is None:
        raise BetaCampaignError("seat_not_accepted", "Доступ можно отозвать только после принятия.")
    if seat.access_revoked_at is None:
        seat.access_revoked_at = _now()
        db.add(_event(seat.id, "access_revoked", actor_user_id))
    return {"id": seat.id, "status": "access_revoked"}


async def list_invitations(db: AsyncSession) -> dict:
    summary = await campaign_summary(db)
    seats = list(
        await db.scalars(select(BetaSeat).order_by(BetaSeat.created_at.desc(), BetaSeat.id.desc()))
    )
    items = []
    now = _now()
    for seat in seats:
        invitation = await _latest_invitation(db, seat.id)
        if seat.access_revoked_at is not None:
            state = "access_revoked"
        elif seat.accepted_at is not None:
            state = "accepted"
        elif invitation is None:
            state = "revoked"
        elif invitation.revoked_at is not None:
            state = "revoked"
        elif _utc(invitation.expires_at) <= now:
            state = "expired"
        else:
            state = "pending"
        items.append(
            {
                "id": seat.id,
                "email": seat.email,
                "status": state,
                "link_expires_at": invitation.expires_at if invitation else None,
                "accepted_at": seat.accepted_at,
                "access_revoked_at": seat.access_revoked_at,
                "created_at": seat.created_at,
            }
        )
    return {**summary, "invitations": items}


async def validate_invitation(
    db: AsyncSession,
    token: str,
    email: str | None = None,
) -> BetaInvitation | None:
    invitation = await db.scalar(
        select(BetaInvitation)
        .options(selectinload(BetaInvitation.seat))
        .where(BetaInvitation.token_digest == _digest(token))
    )
    if invitation is None or invitation.revoked_at is not None:
        return None
    if invitation.accepted_at is not None:
        return None
    if _utc(invitation.expires_at) <= _now():
        return None
    campaign = await _campaign(db)
    if campaign.beta_ends_at is None or _utc(campaign.beta_ends_at) <= _now():
        return None
    if email is not None and normalize_email(invitation.seat.email) != normalize_email(email):
        return None
    return invitation


async def accept_invitation(db: AsyncSession, token: str, user: User) -> datetime:
    if user.email_verified_at is None:
        raise BetaCampaignError(
            "email_not_verified", "Сначала подтвердите email.", status.HTTP_403_FORBIDDEN
        )
    campaign = await _campaign(db, lock=True)
    if campaign.beta_ends_at is None or _utc(campaign.beta_ends_at) <= _now():
        raise BetaCampaignError("campaign_closed", "Кампания уже завершена.")
    invitation = await db.scalar(
        select(BetaInvitation)
        .join(BetaSeat)
        .where(BetaInvitation.token_digest == _digest(token))
        .with_for_update()
    )
    if invitation is None:
        raise BetaCampaignError("invalid_invitation", "Приглашение недействительно.")
    seat = await db.scalar(
        select(BetaSeat).where(BetaSeat.id == invitation.seat_id).with_for_update()
    )
    if seat is None or normalize_email(seat.email) != normalize_email(user.email):
        raise BetaCampaignError(
            "email_mismatch", "Войдите в аккаунт с адресом приглашения.", status.HTTP_403_FORBIDDEN
        )
    if seat.accepted_at is not None and seat.accepted_user_id == user.id:
        if seat.access_revoked_at is None:
            return campaign.beta_ends_at
        if invitation.revoked_at is not None or invitation.accepted_at is not None:
            raise BetaCampaignError("invalid_invitation", "Приглашение недействительно.")
        if _utc(invitation.expires_at) <= _now():
            raise BetaCampaignError("invitation_expired", "Срок приглашения истёк.")
        seat.access_revoked_at = None
        invitation.accepted_at = _now()
        db.add(_event(seat.id, "access_restored", user.id, invitation.id))
        return campaign.beta_ends_at
    if seat.accepted_at is not None or invitation.revoked_at is not None:
        raise BetaCampaignError("invalid_invitation", "Приглашение недействительно.")
    prior_participation = await db.scalar(
        select(BetaSeat.id).where(
            BetaSeat.accepted_user_id == user.id,
            BetaSeat.accepted_at.is_not(None),
        ).limit(1)
    )
    if prior_participation is not None:
        raise BetaCampaignError("participation_exists", "У аккаунта уже есть запись об участии.")
    if _utc(invitation.expires_at) <= _now():
        raise BetaCampaignError("invitation_expired", "Срок приглашения истёк.")
    if await _accepted_count(db) >= campaign.capacity:
        raise BetaCampaignError("campaign_full", "Все места закрытой беты заняты.")
    now = _now()
    seat.accepted_user_id = user.id
    seat.accepted_at = now
    seat.benefits_version = BENEFITS_VERSION
    seat.first_payment_discount_percent = FIRST_PAYMENT_DISCOUNT_PERCENT
    seat.gift_month_after_payments = GIFT_MONTH_AFTER_PAYMENTS
    invitation.accepted_at = now
    db.add(_event(seat.id, "accepted", user.id, invitation.id))
    return campaign.beta_ends_at
