from datetime import datetime, timedelta, timezone

import pytest

from src.modules.auth.model.user import User
from src.modules.auth.service.auth import create_access_token
from src.modules.beta_campaign.model import BetaCampaign, BetaSeat

pytestmark = pytest.mark.integration


async def _user(db, email: str, *, admin: bool = False) -> User:
    user = User(
        email=email,
        password_hash="unused",
        full_name=email.split("@", 1)[0].title(),
        is_admin=admin,
        email_verified_at=datetime.now(timezone.utc),
    )
    db.add(user)
    await db.flush()
    return user


async def _beta_user(db, email: str) -> User:
    user = await _user(db, email)
    db.add(
        BetaSeat(
            email=email,
            accepted_user_id=user.id,
            accepted_at=datetime.now(timezone.utc),
        )
    )
    return user


def _auth(user: User) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user.id)}"}


async def test_private_support_and_feedback_acl(client, db_session):
    owner = await _beta_user(db_session, "owner-support@example.com")
    other = await _beta_user(db_session, "other-support@example.com")
    admin = await _user(db_session, "support-admin@example.com", admin=True)
    db_session.add(
        BetaCampaign(
            id=1,
            capacity=400,
            beta_ends_at=datetime.now(timezone.utc) + timedelta(days=2),
        )
    )
    await db_session.commit()

    owner_headers = _auth(owner)
    other_headers = _auth(other)
    admin_headers = _auth(admin)

    created = await client.get("/api/support/conversations/me", headers=owner_headers)
    assert created.status_code == 200
    conversation_id = created.json()["id"]
    assert created.json()["user_id"] == owner.id

    sent = await client.post(
        "/api/support/conversations/me/messages",
        json={"message": "Initial question"},
        headers=owner_headers,
    )
    assert sent.status_code == 201
    assert sent.json()["items"][0]["body"] == "Initial question"

    inbox = await client.get("/api/admin/support/conversations", headers=admin_headers)
    assert inbox.status_code == 200
    assert any(item["id"] == conversation_id for item in inbox.json()["items"])
    detail = await client.get(
        f"/api/admin/support/conversations/{conversation_id}", headers=admin_headers
    )
    assert detail.status_code == 200
    assert detail.json()["messages"][0]["body"] == "Initial question"
    reply = await client.post(
        f"/api/admin/support/conversations/{conversation_id}/messages",
        json={"message": "Staff answer"},
        headers=admin_headers,
    )
    assert reply.status_code == 201
    staff_detail = await client.get(
        f"/api/admin/support/conversations/{conversation_id}", headers=admin_headers
    )
    assert staff_detail.status_code == 200
    assert staff_detail.json()["messages"][-1]["sender_role"] == "staff"
    messages = await client.get(
        "/api/support/conversations/me/messages", headers=owner_headers
    )
    assert messages.status_code == 200
    assert [item["body"] for item in messages.json()["items"]] == [
        "Initial question",
        "Staff answer",
    ]

    assert (
        await client.get(
            f"/api/support/conversations/{conversation_id}/messages", headers=other_headers
        )
    ).status_code == 404
    assert (
        await client.post(
            f"/api/support/conversations/{conversation_id}/messages",
            json={"message": "Unauthorized"},
            headers=other_headers,
        )
    ).status_code == 404
    assert (
        await client.get(
            f"/api/admin/support/conversations/{conversation_id}", headers=other_headers
        )
    ).status_code == 403
    assert (await client.get("/api/admin/support/conversations")).status_code == 403
    assert (
        await client.get("/api/support/conversations/me")
    ).status_code == 403

    feedback = await client.post(
        "/api/feedback/private",
        json={
            "name": "Forged Name",
            "email": "forged@example.com",
            "subject": "Private review",
            "message": "Only staff should read this",
        },
        headers=owner_headers,
    )
    assert feedback.status_code == 201
    feedback_data = feedback.json()
    assert feedback_data["user_id"] == owner.id
    assert feedback_data["user_name"] == owner.full_name
    assert feedback_data["user_email"] == owner.email

    staff_feedback = await client.get("/api/admin/feedback", headers=admin_headers)
    assert staff_feedback.status_code == 200
    assert staff_feedback.json()["items"][0]["message"] == "Only staff should read this"
    assert (await client.get("/api/admin/feedback")).status_code == 403
    assert (await client.get("/api/admin/feedback", headers=other_headers)).status_code == 403
    assert (await client.get("/api/feedback/private", headers=other_headers)).status_code == 405
    assert (
        await client.get(f"/api/admin/feedback/{feedback_data['id']}", headers=other_headers)
    ).status_code == 403


async def test_support_is_available_to_authenticated_users_and_feedback_stays_beta_only(
    client, db_session
):
    user = await _user(db_session, "non-beta@example.com")
    other = await _user(db_session, "other-non-beta@example.com")
    admin = await _user(db_session, "support-admin@example.com", admin=True)
    user_headers = _auth(user)
    other_headers = _auth(other)

    conversation = await client.get("/api/support/conversations/me", headers=user_headers)
    assert conversation.status_code == 200
    conversation_id = conversation.json()["id"]
    assert conversation.json()["user_id"] == user.id

    sent = await client.post(
        "/api/support/conversations/me/messages",
        json={"message": "Question from a non-beta account"},
        headers=user_headers,
    )
    assert sent.status_code == 201
    assert sent.json()["items"][0]["body"] == "Question from a non-beta account"

    other_messages = await client.get(
        "/api/support/conversations/me/messages", headers=other_headers
    )
    assert other_messages.status_code == 200
    assert other_messages.json()["items"] == []

    staff_inbox = await client.get(
        "/api/admin/support/conversations", headers=_auth(admin)
    )
    assert staff_inbox.status_code == 200
    assert any(item["id"] == conversation_id for item in staff_inbox.json()["items"])

    reply = await client.post(
        f"/api/admin/support/conversations/{conversation_id}/messages",
        json={"message": "Reply to a non-beta account"},
        headers=_auth(admin),
    )
    assert reply.status_code == 201
    messages = await client.get(
        "/api/support/conversations/me/messages", headers=user_headers
    )
    assert [item["body"] for item in messages.json()["items"]] == [
        "Question from a non-beta account",
        "Reply to a non-beta account",
    ]

    assert (await client.get("/api/support/conversations/me")).status_code == 403
    assert (await client.get("/api/admin/support/conversations")).status_code == 403
    assert (
        await client.get(
            f"/api/admin/support/conversations/{conversation_id}", headers=other_headers
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/feedback/private",
            json={"subject": "Private review", "message": "Beta-only feedback"},
            headers=user_headers,
        )
    ).status_code == 403

    public_contact = await client.post(
        "/api/feedback",
        json={
            "name": "Contact visitor",
            "email": "visitor@example.com",
            "subject": "Contact form",
            "message": "Existing public contacts path",
        },
    )
    assert public_contact.status_code == 202
