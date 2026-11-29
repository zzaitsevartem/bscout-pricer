import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from src.config import settings
from src.database import get_db
from src.middleware.client_ip import client_ip
from src.modules.auth.model.user import User
from src.modules.auth.schema.oauth import (
    IdentityResponse,
    TelegramLinkRequest,
    TelegramNonceResponse,
    VKAuthorizeResponse,
    VKAuthResponse,
    VKCallbackRequest,
    VKLinkAuthorizeRequest,
)
from src.modules.auth.service.auth import password_exceeds_bcrypt_limit, verify_password
from src.modules.auth.service.email_verification_service import require_verified_email
from src.modules.auth.service.oauth_service import (
    INVALID_STATE_MESSAGE,
    TELEGRAM_NONCE_TTL_SECONDS,
    TELEGRAM_NOT_CONFIGURED_CODE,
    TELEGRAM_NOT_CONFIGURED_MESSAGE,
    VK_PROVIDER,
    VK_STATE_TTL_SECONDS,
    OAuthError,
    VKClient,
    build_vk_authorize_url,
    consume_telegram_nonce,
    consume_telegram_payload,
    consume_vk_state,
    create_telegram_nonce,
    create_vk_state,
    ensure_vk_configured,
    get_user_identity,
    get_vk_client,
    link_telegram_identity,
    link_vk_identity,
    login_or_register_vk,
    require_vk_state,
    unlink_telegram_identity,
    unlink_vk_identity,
    verify_telegram_auth,
)
from src.modules.auth.service.token_service import issue_token_pair, revoke_all_for_user
from src.modules.shared import get_current_user, get_current_user_optional

router = APIRouter(prefix="/api/auth", tags=["auth"])
VK_BROWSER_COOKIE = "bscout_vk_browser"


def _http_error(exc: OAuthError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=exc.as_detail())


def _client_info(request: Request) -> tuple[str | None, str | None]:
    user_agent = request.headers.get("user-agent")
    return user_agent, client_ip(request)


async def _authorize_vk(
    response: Response, purpose: str, user_id: int | None = None
) -> VKAuthorizeResponse:
    ensure_vk_configured()
    binding = secrets.token_urlsafe(32)
    state = await create_vk_state(binding, purpose, user_id)
    response.set_cookie(
        VK_BROWSER_COOKIE,
        binding,
        max_age=VK_STATE_TTL_SECONDS,
        path="/api/auth/vk",
        httponly=True,
        secure=settings.frontend_base_url.lower().startswith("https://"),
        samesite="lax",
    )
    response.headers["Cache-Control"] = "no-store"
    return VKAuthorizeResponse(
        authorize_url=build_vk_authorize_url(state),
        state=state,
        expires_in=VK_STATE_TTL_SECONDS,
    )


@router.get("/vk/authorize", response_model=VKAuthorizeResponse)
async def vk_authorize(
    response: Response,
    purpose: str = Query(default="login", pattern="^(login|link)$"),
    current_user: User | None = Depends(get_current_user_optional),
):
    if purpose == "link":
        if current_user is None:
            raise HTTPException(status_code=401, detail=INVALID_STATE_MESSAGE)
        raise HTTPException(status_code=403, detail="Для привязки ВКонтакте подтвердите пароль.")
    try:
        return await _authorize_vk(response, "login")
    except OAuthError as exc:
        raise _http_error(exc) from None


@router.post("/vk/link/authorize", response_model=VKAuthorizeResponse)
async def vk_link_authorize(
    body: VKLinkAuthorizeRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
):
    await require_verified_email(current_user)
    if password_exceeds_bcrypt_limit(body.current_password) or not verify_password(
        body.current_password, current_user.password_hash
    ):
        raise HTTPException(status_code=401, detail="Неверный текущий пароль.")
    try:
        return await _authorize_vk(response, "link", current_user.id)
    except OAuthError as exc:
        raise _http_error(exc) from None


@router.post("/vk/callback", response_model=VKAuthResponse)
async def vk_callback(
    body: VKCallbackRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    vk_client: VKClient = Depends(get_vk_client),
):
    try:
        binding = request.cookies.get(VK_BROWSER_COOKIE)
        require_vk_state(await consume_vk_state(body.state, binding), "login")
        profile = await vk_client.exchange_code(body.code)
        user, created = await login_or_register_vk(db, profile)
    except OAuthError as exc:
        raise _http_error(exc)

    user_agent, ip_address = _client_info(request)
    access_token, refresh_token = await issue_token_pair(
        db, user.id, user_agent=user_agent, ip_address=ip_address
    )
    return VKAuthResponse(access_token=access_token, refresh_token=refresh_token, created=created)


@router.post("/vk/link", response_model=IdentityResponse)
async def vk_link(
    body: VKCallbackRequest,
    request: Request,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    vk_client: VKClient = Depends(get_vk_client),
):
    try:
        binding = request.cookies.get(VK_BROWSER_COOKIE)
        require_vk_state(await consume_vk_state(body.state, binding), "link", current_user.id)
        profile = await vk_client.exchange_code(body.code)
        identity = await link_vk_identity(db, current_user, profile)
    except OAuthError as exc:
        raise _http_error(exc)
    return IdentityResponse.model_validate(identity)


@router.get("/vk/link")
async def vk_link_status(
    response: Response,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict[str, bool]:
    response.headers["Cache-Control"] = "no-store"
    return {"linked": await get_user_identity(db, current_user.id, VK_PROVIDER) is not None}


@router.delete("/vk/link", status_code=status.HTTP_204_NO_CONTENT)
async def vk_unlink(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        await unlink_vk_identity(db, current_user)
        await revoke_all_for_user(db, current_user.id, reason="vk_unlinked")
    except OAuthError as exc:
        raise _http_error(exc)
    return None


@router.post("/telegram/prepare", response_model=TelegramNonceResponse)
async def telegram_prepare(current_user: User = Depends(get_current_user)):
    try:
        if not settings.telegram_bot_token:
            raise OAuthError(
                TELEGRAM_NOT_CONFIGURED_CODE,
                TELEGRAM_NOT_CONFIGURED_MESSAGE,
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        nonce = await create_telegram_nonce(current_user.id)
    except OAuthError as exc:
        raise _http_error(exc)
    return TelegramNonceResponse(
        nonce=nonce,
        expires_in=TELEGRAM_NONCE_TTL_SECONDS,
        bot_username=settings.telegram_bot_username,
    )


@router.post("/telegram/link", response_model=IdentityResponse)
async def telegram_link(
    body: TelegramLinkRequest,
    nonce: str = Query(min_length=1, max_length=256),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    fields = body.signed_fields()
    try:
        verify_telegram_auth(fields, body.hash)
        await consume_telegram_nonce(nonce, current_user.id)
        identity = await link_telegram_identity(db, current_user, fields)
        await consume_telegram_payload(body.hash)
    except OAuthError as exc:
        raise _http_error(exc)
    return IdentityResponse.model_validate(identity)


@router.delete("/telegram/link", status_code=status.HTTP_204_NO_CONTENT)
async def telegram_unlink(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        await unlink_telegram_identity(db, current_user)
    except OAuthError as exc:
        raise _http_error(exc)
    return None
