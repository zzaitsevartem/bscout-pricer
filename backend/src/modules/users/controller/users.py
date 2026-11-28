from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.middleware.subscription_guard import get_active_subscription, get_current_plan
from src.modules.auth.model.user import Subscription, User
from src.modules.auth.schema.user import (
    SubscriptionCreateRequest,
    SubscriptionResponse,
    UserResponse,
    UserUpdateRequest,
)
from src.modules.auth.service.auth import get_user_by_username
from src.modules.auth.service.email_verification_service import require_verified_email
from src.modules.beta_campaign.service.beta_campaign_service import beta_entitlement
from src.modules.payment.service.plans import get_plan
from src.modules.shared import get_current_user

router = APIRouter(prefix="/api/users", tags=["users"])

USERNAME_CHANGE_COOLDOWN_SECONDS = 300


def enforce_username_change_cooldown(user: User) -> None:
    if user.username_changed_at is None:
        return
    elapsed = datetime.now(timezone.utc) - user.username_changed_at
    if elapsed >= timedelta(seconds=USERNAME_CHANGE_COOLDOWN_SECONDS):
        return
    remaining_seconds = USERNAME_CHANGE_COOLDOWN_SECONDS - elapsed.total_seconds()
    remaining_minutes = max(1, int(remaining_seconds // 60) + 1)
    raise HTTPException(
        status_code=status.HTTP_429_TOO_MANY_REQUESTS,
        detail=(
            "Сменить логин можно не чаще раза в 5 минут. " f"Подождите ещё {remaining_minutes} мин."
        ),
    )


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/me/access")
async def get_my_access(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    subscription = await get_active_subscription(db, current_user.id)
    beta = await beta_entitlement(db, current_user.id)
    effective_plan = await get_current_plan(db, current_user.id)
    source = (
        "subscription"
        if subscription is not None
        and (not beta["active"] or subscription.plan.value == "advanced")
        else "beta"
        if beta["active"]
        else "free"
    )
    return {
        "effective_plan": effective_plan.value if effective_plan else None,
        "access_source": source,
        "beta": beta,
    }


@router.patch("/me", response_model=UserResponse)
async def update_me(
    body: UserUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if body.full_name is not None:
        current_user.full_name = body.full_name
    if body.phone is not None:
        current_user.phone = body.phone
    if body.company is not None:
        current_user.company = body.company
    if body.username is not None:
        if current_user.username != body.username:
            enforce_username_change_cooldown(current_user)
            owner = await get_user_by_username(db, body.username)
            if owner is not None and owner.id != current_user.id:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Login is already taken",
                )
            current_user.username = body.username
            current_user.username_changed_at = datetime.now(timezone.utc)

    try:
        await db.flush()
    except IntegrityError:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Login is already taken",
        )
    await db.refresh(current_user)
    return current_user


@router.get("/me/subscription", response_model=SubscriptionResponse)
async def get_my_subscription(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    subscription = await get_active_subscription(db, current_user.id)
    if subscription is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active subscription found",
        )
    scheduled = await db.scalar(
        select(Subscription)
        .where(
            Subscription.user_id == current_user.id,
            Subscription.is_active.is_(True),
            Subscription.start_date >= subscription.end_date,
        )
        .order_by(Subscription.start_date, Subscription.id)
        .limit(1)
    )
    response = SubscriptionResponse.model_validate(subscription)
    if scheduled:
        response.next_plan = scheduled.plan
        response.next_start_date = scheduled.start_date
    return response


@router.post(
    "/me/subscription", response_model=SubscriptionResponse, status_code=status.HTTP_201_CREATED
)
async def create_subscription(
    body: SubscriptionCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    existing_active = await get_active_subscription(db, current_user.id)
    if existing_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User already has an active subscription",
        )

    await require_verified_email(current_user)

    if get_plan(body.plan).price > 0:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": "payment_required",
                "message": (
                    "Платные тарифы оформляются через оплату: "
                    "создайте платёж на /api/payment/subscribe."
                ),
            },
        )

    raise HTTPException(
        status_code=status.HTTP_402_PAYMENT_REQUIRED,
        detail={"code": "payment_required", "message": "Пробный период выдаётся при регистрации."},
    )
