from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.modules.auth.model.user import User
from src.modules.beta_campaign.schema.beta_campaign import (
    CampaignIssuanceUpdateRequest,
    CampaignSummary,
    CampaignUpdateRequest,
    InvitationAcceptedResponse,
    InvitationCreatedResponse,
    InvitationCreateRequest,
    InvitationListResponse,
    InvitationPreviewResponse,
    InvitationReissueRequest,
    InvitationTokenRequest,
)
from src.modules.beta_campaign.service.beta_campaign_service import (
    BetaCampaignError,
    accept_invitation,
    campaign_summary,
    create_invitation,
    list_invitations,
    reissue_invitation,
    revoke_beta_access,
    revoke_invitation,
    set_campaign_end,
    set_issuance_paused,
    validate_invitation,
)
from src.modules.shared import get_current_admin, get_current_user

admin_router = APIRouter(prefix="/api/admin/beta", tags=["admin-beta"])
router = APIRouter(prefix="/api/beta/invitations", tags=["beta-invitations"])


def _raise(error: BetaCampaignError) -> None:
    raise HTTPException(status_code=error.status_code, detail=error.as_detail()) from error


@admin_router.get("/campaign", response_model=CampaignSummary)
async def get_campaign(
    db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return await campaign_summary(db)


@admin_router.put("/campaign", response_model=CampaignSummary)
async def update_campaign(
    body: CampaignUpdateRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    try:
        return await set_campaign_end(db, body.beta_ends_at)
    except BetaCampaignError as exc:
        _raise(exc)


@admin_router.patch("/campaign/issuance", response_model=CampaignSummary)
async def update_campaign_issuance(
    body: CampaignIssuanceUpdateRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    return await set_issuance_paused(db, body.issuance_paused)


@admin_router.get("/invitations", response_model=InvitationListResponse)
async def get_invitations(
    db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return await list_invitations(db)


@admin_router.post(
    "/invitations", response_model=InvitationCreatedResponse, status_code=status.HTTP_201_CREATED
)
async def issue_invitation(
    body: InvitationCreateRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    try:
        return await create_invitation(db, body.email, body.link_expires_at, admin.id)
    except BetaCampaignError as exc:
        _raise(exc)


@admin_router.post("/invitations/{seat_id}/revoke")
async def revoke_invite(
    seat_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    try:
        return await revoke_invitation(db, seat_id, admin.id)
    except BetaCampaignError as exc:
        _raise(exc)


@admin_router.post("/invitations/{seat_id}/reissue", response_model=InvitationCreatedResponse)
async def reissue_invite(
    seat_id: int,
    body: InvitationReissueRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    try:
        return await reissue_invitation(db, seat_id, body.link_expires_at, admin.id)
    except BetaCampaignError as exc:
        _raise(exc)


@admin_router.post("/invitations/{seat_id}/revoke-access")
async def revoke_access(
    seat_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    try:
        return await revoke_beta_access(db, seat_id, admin.id)
    except BetaCampaignError as exc:
        _raise(exc)


@router.post("/preview", response_model=InvitationPreviewResponse)
async def preview_invitation(body: InvitationTokenRequest, db: AsyncSession = Depends(get_db)):
    return InvitationPreviewResponse(
        valid=await validate_invitation(db, body.invitation_token) is not None
    )


@router.post("/accept", response_model=InvitationAcceptedResponse)
async def accept_beta_invitation(
    body: InvitationTokenRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    try:
        beta_ends_at = await accept_invitation(db, body.invitation_token, user)
    except BetaCampaignError as exc:
        _raise(exc)
    return InvitationAcceptedResponse(beta_ends_at=beta_ends_at)
