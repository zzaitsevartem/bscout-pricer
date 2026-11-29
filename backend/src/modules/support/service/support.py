from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from src.modules.auth.model.user import User
from src.modules.beta_campaign.service.beta_campaign_service import beta_entitlement
from src.modules.support.model import PrivateFeedback, SupportConversation, SupportMessage


async def require_active_beta(db: AsyncSession, user_id: int) -> None:
    entitlement = await beta_entitlement(db, user_id)
    if not entitlement["active"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Active beta access required"
        )


async def get_or_create_conversation(db: AsyncSession, user_id: int) -> SupportConversation:
    await db.execute(
        insert(SupportConversation)
        .values(user_id=user_id)
        .on_conflict_do_nothing(index_elements=[SupportConversation.user_id])
    )
    conversation = await db.scalar(
        select(SupportConversation).where(SupportConversation.user_id == user_id)
    )
    await db.commit()
    return conversation


async def list_messages(db: AsyncSession, conversation_id: int) -> list[SupportMessage]:
    result = await db.scalars(
        select(SupportMessage)
        .where(SupportMessage.conversation_id == conversation_id)
        .order_by(SupportMessage.created_at, SupportMessage.id)
    )
    return list(result)


async def send_message(
    db: AsyncSession,
    conversation: SupportConversation,
    sender: User,
    message: str,
    sender_role: str,
) -> SupportMessage:
    row = SupportMessage(
        conversation_id=conversation.id,
        sender_id=sender.id,
        sender_role=sender_role,
        body=message.strip(),
    )
    db.add(row)
    conversation.updated_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(row)
    return row


async def list_conversations(db: AsyncSession) -> list[tuple[SupportConversation, User]]:
    result = await db.execute(
        select(SupportConversation, User)
        .join(User, User.id == SupportConversation.user_id)
        .order_by(SupportConversation.updated_at.desc(), SupportConversation.id.desc())
    )
    return list(result.all())


async def create_feedback(
    db: AsyncSession, user: User, subject: str, message: str
) -> PrivateFeedback:
    row = PrivateFeedback(user_id=user.id, subject=subject.strip(), message=message.strip())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row


async def list_feedback(db: AsyncSession) -> list[tuple[PrivateFeedback, User]]:
    result = await db.execute(
        select(PrivateFeedback, User)
        .join(User, User.id == PrivateFeedback.user_id)
        .order_by(PrivateFeedback.created_at.desc(), PrivateFeedback.id.desc())
    )
    return list(result.all())
