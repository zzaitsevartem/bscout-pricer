from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.modules.auth.model.user import User
from src.modules.shared import get_current_admin, get_current_user
from src.modules.support.model import PrivateFeedback, SupportConversation
from src.modules.support.schema import (
    ConversationResponse,
    FeedbackCreateRequest,
    FeedbackListResponse,
    FeedbackResponse,
    MessageCreateRequest,
    MessageListResponse,
    MessageResponse,
)
from src.modules.support.service import (
    create_feedback,
    get_or_create_conversation,
    list_conversations,
    list_feedback,
    list_messages,
    require_active_beta,
    send_message,
)

support_router = APIRouter(prefix="/api/support", tags=["support"])
admin_support_router = APIRouter(prefix="/api/admin/support", tags=["admin-support"])
private_feedback_router = APIRouter(prefix="/api/feedback", tags=["private-feedback"])
admin_feedback_router = APIRouter(prefix="/api/admin/feedback", tags=["admin-feedback"])


def _conversation_response(conversation, user, messages=()):
    return ConversationResponse(
        id=conversation.id,
        user_id=user.id,
        user_name=user.full_name,
        user_email=user.email,
        created_at=conversation.created_at,
        updated_at=conversation.updated_at,
        messages=[_message_response(message) for message in messages],
    )


def _message_response(message):
    return MessageResponse(
        id=message.id,
        sender_id=message.sender_id,
        sender_role=message.sender_role,
        body=message.body,
        created_at=message.created_at,
    )


async def _message_list_response(db: AsyncSession, conversation: SupportConversation):
    messages = await list_messages(db, conversation.id)
    return {"items": [_message_response(message) for message in messages]}


def _feedback_response(feedback, user):
    return FeedbackResponse(
        id=feedback.id,
        user_id=user.id,
        user_name=user.full_name,
        user_email=user.email,
        subject=feedback.subject,
        message=feedback.message,
        created_at=feedback.created_at,
    )


@support_router.get("/conversations/me", response_model=ConversationResponse)
async def get_my_conversation(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    await require_active_beta(db, user.id)
    conversation = await get_or_create_conversation(db, user.id)
    return _conversation_response(conversation, user, await list_messages(db, conversation.id))


@support_router.get("/conversations/me/messages", response_model=MessageListResponse)
async def get_my_messages(
    db: AsyncSession = Depends(get_db), user: User = Depends(get_current_user)
):
    await require_active_beta(db, user.id)
    conversation = await get_or_create_conversation(db, user.id)
    return await _message_list_response(db, conversation)


@support_router.post(
    "/conversations/me/messages", response_model=MessageListResponse, status_code=201
)
async def post_my_message(
    body: MessageCreateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await require_active_beta(db, user.id)
    conversation = await get_or_create_conversation(db, user.id)
    await send_message(db, conversation, user, body.message, "user")
    return await _message_list_response(db, conversation)


@admin_support_router.get("/conversations")
async def get_support_inbox(
    db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return {
        "items": [
            _conversation_response(conversation, owner)
            for conversation, owner in await list_conversations(db)
        ]
    }


@admin_support_router.get("/conversations/{conversation_id}", response_model=ConversationResponse)
async def get_support_conversation(
    conversation_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    row = await db.execute(
        select(SupportConversation, User)
        .join(User, User.id == SupportConversation.user_id)
        .where(SupportConversation.id == conversation_id)
    )
    match = row.first()
    if match is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    conversation, owner = match
    return _conversation_response(conversation, owner, await list_messages(db, conversation.id))


@admin_support_router.post(
    "/conversations/{conversation_id}/messages", response_model=MessageListResponse, status_code=201
)
async def post_support_reply(
    conversation_id: int,
    body: MessageCreateRequest,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    conversation = await db.get(SupportConversation, conversation_id)
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    await send_message(db, conversation, admin, body.message, "staff")
    return await _message_list_response(db, conversation)


@private_feedback_router.post("/private", response_model=FeedbackResponse, status_code=201)
async def post_private_feedback(
    body: FeedbackCreateRequest,
    db: AsyncSession = Depends(get_db),
    user: User = Depends(get_current_user),
):
    await require_active_beta(db, user.id)
    feedback = await create_feedback(db, user, body.subject, body.message)
    return _feedback_response(feedback, user)


@admin_feedback_router.get("", response_model=FeedbackListResponse)
async def get_private_feedback(
    db: AsyncSession = Depends(get_db), admin: User = Depends(get_current_admin)
):
    return {
        "items": [
            _feedback_response(feedback, owner)
            for feedback, owner in await list_feedback(db)
        ]
    }


@admin_feedback_router.get("/{feedback_id}", response_model=FeedbackResponse)
async def get_private_feedback_item(
    feedback_id: int,
    db: AsyncSession = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    row = await db.execute(
        select(PrivateFeedback, User)
        .join(User, User.id == PrivateFeedback.user_id)
        .where(PrivateFeedback.id == feedback_id)
    )
    match = row.first()
    if match is None:
        raise HTTPException(status_code=404, detail="Feedback not found")
    return _feedback_response(*match)
