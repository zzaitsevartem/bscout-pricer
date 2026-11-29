from datetime import datetime

from pydantic import BaseModel, EmailStr, Field, field_validator


class CampaignUpdateRequest(BaseModel):
    beta_ends_at: datetime | None


class CampaignSummary(BaseModel):
    capacity: int
    accepted_count: int
    remaining_count: int
    beta_ends_at: datetime | None
    issuance_paused: bool


class CampaignIssuanceUpdateRequest(BaseModel):
    issuance_paused: bool


class InvitationCreateRequest(BaseModel):
    email: EmailStr
    link_expires_at: datetime

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().casefold()


class InvitationReissueRequest(BaseModel):
    link_expires_at: datetime


class InvitationResponse(BaseModel):
    id: int
    email: str
    status: str
    link_expires_at: datetime | None
    accepted_at: datetime | None
    access_revoked_at: datetime | None
    created_at: datetime


class InvitationListResponse(CampaignSummary):
    invitations: list[InvitationResponse]


class InvitationCreatedResponse(BaseModel):
    id: int
    email: str
    invite_url: str
    link_expires_at: datetime
    beta_ends_at: datetime
    status: str = "pending"


class InvitationTokenRequest(BaseModel):
    invitation_token: str = Field(min_length=20, max_length=256)


class InvitationPreviewResponse(BaseModel):
    valid: bool


class InvitationAcceptedResponse(BaseModel):
    accepted: bool = True
    beta_ends_at: datetime
