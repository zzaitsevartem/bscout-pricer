from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class MessageCreateRequest(BaseModel):
    message: str = Field(min_length=1, max_length=5000)

    @field_validator("message")
    @classmethod
    def strip_message(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be blank")
        return value


class MessageResponse(BaseModel):
    id: int
    sender_id: int
    sender_role: str
    body: str
    created_at: datetime


class MessageListResponse(BaseModel):
    items: list[MessageResponse]


class ConversationResponse(BaseModel):
    id: int
    user_id: int
    user_name: str
    user_email: str
    created_at: datetime
    updated_at: datetime
    messages: list[MessageResponse] = Field(default_factory=list)


class FeedbackCreateRequest(BaseModel):
    subject: str = Field(min_length=1, max_length=200)
    message: str = Field(min_length=1, max_length=5000)

    @field_validator("subject", "message")
    @classmethod
    def strip_required_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Value cannot be blank")
        return value


class FeedbackResponse(BaseModel):
    id: int
    user_id: int
    user_name: str
    user_email: str
    subject: str
    message: str
    created_at: datetime


class FeedbackListResponse(BaseModel):
    items: list[FeedbackResponse]
