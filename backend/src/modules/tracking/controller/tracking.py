from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.middleware.subscription_guard import (
    get_current_plan,
    require_active_subscription,
    require_feature,
)
from src.modules.auth.model.user import PlanEnum, Subscription, User
from src.modules.payment.service.plans import get_plan
from src.modules.shared import get_current_user
from src.modules.tracking.schema.tracking import (
    TRACKING_LIMIT_REACHED_CODE,
    TrackedDeviceMutationResponse,
    TrackedDeviceResponse,
    TrackedProductCreateRequest,
    TrackedProductListResponse,
    TrackedProductResponse,
    TrackedProductUpdateRequest,
    TrackingUsageResponse,
)
from src.modules.tracking.service.device_tracking import DeviceTrackingService
from src.modules.tracking.service.tracking_service import TrackingService

router = APIRouter(prefix="/api/tracking", tags=["tracking"])

GATED = [Depends(require_active_subscription)]

PRODUCT_NOT_FOUND = "Canonical product not found"
TRACKED_NOT_FOUND = "Tracked product not found"


async def _require_tracking_slot(db: AsyncSession, user_id: int, plan: PlanEnum) -> None:
    definition = get_plan(plan)
    limit = definition.tracked_products
    used = await TrackingService.count_active(
        db, user_id, include_devices=definition.device_tracking
    )
    if used >= limit:
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail={
                "code": TRACKING_LIMIT_REACHED_CODE,
                "limit": limit,
                "used": used,
                "plan": plan.value,
                "message": (
                    f"Лимит тарифа «{definition.name_ru}» — {limit}. Сейчас занято мест: {used}. "
                    "Освободите место в списке отслеживания, чтобы добавить новую позицию."
                ),
            },
        )


@router.get(
    "/devices",
    response_model=list[TrackedDeviceResponse],
    dependencies=[Depends(require_feature("device_tracking"))],
)
async def list_tracked_devices(
    db: AsyncSession = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return await DeviceTrackingService.list_for_user(db, current_user.id)


@router.put(
    "/devices/{device_id}",
    response_model=TrackedDeviceMutationResponse,
)
async def track_device(
    device_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    subscription: Subscription = Depends(require_feature("device_tracking")),
):
    await TrackingService.lock_quota(db, current_user.id)
    if await DeviceTrackingService.is_tracked(db, current_user.id, device_id):
        return {"device_id": device_id}
    await _require_tracking_slot(db, current_user.id, subscription.plan)
    result = await DeviceTrackingService.add(db, current_user.id, device_id)
    if result is None:
        raise HTTPException(status_code=404, detail="Device not found")
    return result


@router.delete(
    "/devices/{device_id}",
    status_code=204,
    dependencies=[Depends(require_feature("device_tracking"))],
)
async def untrack_device(
    device_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    await DeviceTrackingService.remove(db, current_user.id, device_id)


@router.get("/usage", response_model=TrackingUsageResponse)
async def get_tracking_usage(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    plan = await get_current_plan(db, current_user.id)
    definition = get_plan(plan) if plan is not None else None
    used = await TrackingService.count_active(
        db, current_user.id, include_devices=bool(definition and definition.device_tracking)
    )
    limit = definition.tracked_products if definition is not None else 0
    return TrackingUsageResponse(
        used=used,
        limit=limit,
        remaining=max(limit - used, 0),
        plan=plan,
    )


@router.get("", response_model=TrackedProductListResponse, dependencies=GATED)
async def list_tracked_products(
    is_active: bool | None = Query(default=None),
    page: int = Query(default=1, ge=1, le=100_000),
    per_page: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    results, total = await TrackingService.list_for_user(
        db=db,
        user_id=current_user.id,
        is_active=is_active,
        page=page,
        per_page=per_page,
    )
    return TrackedProductListResponse(results=results, total=total, page=page, per_page=per_page)


@router.post(
    "",
    response_model=TrackedProductResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_tracked_product(
    payload: TrackedProductCreateRequest,
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    subscription: Subscription = Depends(require_active_subscription),
):
    snapshot = await TrackingService.product_snapshot(db, payload.product_id)
    if snapshot is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=PRODUCT_NOT_FOUND)

    await TrackingService.lock_quota(db, current_user.id)
    existing = await TrackingService.get_by_product(db, current_user.id, payload.product_id)
    if existing is not None and existing.is_active:
        if payload.target_price is not None:
            existing.target_price = payload.target_price
            await db.flush()
        response.status_code = status.HTTP_200_OK
        return await TrackingService.build_response(db, existing, snapshot)

    await _require_tracking_slot(db, current_user.id, subscription.plan)

    if existing is not None:
        tracked = await TrackingService.reactivate(
            db, existing, payload.target_price, snapshot["min_price_retail"]
        )
        response.status_code = status.HTTP_200_OK
    else:
        tracked = await TrackingService.create(
            db,
            user_id=current_user.id,
            product_id=payload.product_id,
            target_price=payload.target_price,
            last_seen_price=snapshot["min_price_retail"],
        )

    return await TrackingService.build_response(db, tracked, snapshot)


@router.patch("/{tracked_id}", response_model=TrackedProductResponse)
async def update_tracked_product(
    tracked_id: int,
    payload: TrackedProductUpdateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    subscription: Subscription = Depends(require_active_subscription),
):
    await TrackingService.lock_quota(db, current_user.id)
    tracked = await TrackingService.get_by_id(db, current_user.id, tracked_id)
    if tracked is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TRACKED_NOT_FOUND)

    changes = payload.model_dump(exclude_unset=True)
    if changes.get("is_active") is True and not tracked.is_active:
        await _require_tracking_slot(db, current_user.id, subscription.plan)

    tracked = await TrackingService.apply_update(db, tracked, changes)
    return await TrackingService.build_response(db, tracked)


@router.delete("/{tracked_id}", status_code=status.HTTP_204_NO_CONTENT, dependencies=GATED)
async def delete_tracked_product(
    tracked_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    tracked = await TrackingService.get_by_id(db, current_user.id, tracked_id)
    if tracked is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=TRACKED_NOT_FOUND)

    await TrackingService.delete(db, tracked)
    return None
