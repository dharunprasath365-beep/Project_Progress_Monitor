from __future__ import annotations

import re
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import (
    create_access_token,
    create_oauth_state,
    encrypt_secret,
    get_current_user,
    unusable_oauth_password_hash,
    verify_oauth_state,
)
from app.config import get_settings
from app.database import get_db
from app.models import User
from app.schemas import OAuthLinkStartOut, OAuthProvidersOut, OAuthProviderStatus, UserBrief
from app.services import apply_invite_if_valid, user_to_brief

router = APIRouter(prefix="/api/auth/oauth", tags=["oauth"])

AVATAR_PALETTE = [
    "#4F46E5",
    "#0D9488",
    "#D97706",
    "#E11D48",
    "#7C3AED",
    "#0284C7",
    "#059669",
]


def _resolve_safe_frontend_url(requested: str | None) -> str:
    settings = get_settings()
    fallback = settings.primary_frontend_url
    if not requested:
        return fallback
    candidate = requested.strip().rstrip("/")
    allowed = set(settings.cors_origin_list) | {fallback}
    if candidate in allowed:
        return candidate
    if settings.cors_origin_regex:
        try:
            if re.fullmatch(settings.cors_origin_regex, candidate):
                return candidate
        except re.error:
            pass
    return fallback


def _callback_url(provider: str) -> str:
    base = get_settings().backend_public_url.strip().rstrip("/")
    return f"{base}/api/auth/oauth/{provider}/callback"


def _build_authorize_url(provider: str, state: str, *, include_calendar: bool = False) -> str:
    settings = get_settings()
    redirect_uri = _callback_url(provider)
    if provider == "google":
        if not settings.google_oauth_enabled:
            raise HTTPException(
                status_code=503,
                detail="Google OAuth is not configured on the server yet (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET).",
            )
        scope = (
            "openid email profile https://www.googleapis.com/auth/calendar.events"
            if include_calendar
            else "openid email profile"
        )
        params = {
            "client_id": settings.google_client_id,
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": scope,
            "state": state,
            "prompt": "consent" if include_calendar else "select_account",
        }
        if include_calendar:
            params["access_type"] = "offline"
        return f"https://accounts.google.com/o/oauth2/v2/auth?{urlencode(params)}"

    if provider == "github":
        if not settings.github_oauth_enabled:
            raise HTTPException(
                status_code=503,
                detail="GitHub OAuth is not configured on the server yet (set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET).",
            )
        params = {
            "client_id": settings.github_client_id,
            "redirect_uri": redirect_uri,
            "scope": settings.github_oauth_scope.strip() or "read:user user:email",
            "state": state,
        }
        return f"https://github.com/login/oauth/authorize?{urlencode(params)}"

    raise HTTPException(status_code=404, detail="Unsupported OAuth provider")


def _error_redirect(frontend_url: str, message: str, mode: str = "login") -> RedirectResponse:
    dest = "/meetings" if mode == "calendar_link" else ("/team" if mode == "link" else "/auth/callback")
    return RedirectResponse(url=f"{frontend_url}{dest}#error={urlencode({'m': message})[2:]}")


def _upsert_or_link_user(
    db: Session,
    *,
    provider: str,
    provider_id: str,
    email: str,
    name: str,
    avatar_url: str,
    github_username: str = "",
    github_access_token: str | None = None,
    mode: str = "login",
    link_user_id: int | None = None,
    invite_code: str | None = None,
) -> User:
    clean_email = email.strip().lower()

    if mode == "link" and link_user_id is not None:
        user = db.get(User, link_user_id)
        if not user:
            raise HTTPException(status_code=404, detail="Account to link was not found")
        if provider == "google":
            other = db.scalar(select(User).where(User.google_id == provider_id, User.id != user.id))
            if other:
                raise HTTPException(
                    status_code=409, detail="This Google account is already linked to another member."
                )
            user.google_id = provider_id
        else:
            other = db.scalar(select(User).where(User.github_id == provider_id, User.id != user.id))
            if other:
                raise HTTPException(
                    status_code=409, detail="This GitHub account is already linked to another member."
                )
            user.github_id = provider_id
            user.github_username = github_username or user.github_username
            if github_access_token:
                user.github_token_encrypted = encrypt_secret(github_access_token)
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url
        db.commit()
        db.refresh(user)
        return user

    # Login or sign up flow
    if provider == "google":
        user = db.scalar(select(User).where(User.google_id == provider_id))
    else:
        user = db.scalar(select(User).where(User.github_id == provider_id))

    if user is None and clean_email:
        user = db.scalar(select(User).where(User.email == clean_email))

    if user is None:
        count = len(list(db.scalars(select(User.id)).all()))
        user = User(
            name=(name or clean_email.split("@")[0] or "Teammate").strip()[:100],
            email=clean_email,
            password_hash=unusable_oauth_password_hash(),
            role_title="Team Member",
            avatar_color=AVATAR_PALETTE[count % len(AVATAR_PALETTE)],
            avatar_url=avatar_url or "",
            auth_provider=provider,
            is_admin=(count == 0),
            google_id=provider_id if provider == "google" else None,
            github_id=provider_id if provider == "github" else None,
            github_username=github_username if provider == "github" else "",
            github_token_encrypted=(
                encrypt_secret(github_access_token) if provider == "github" else None
            ),
        )
        db.add(user)
        db.flush()
    else:
        if provider == "google":
            user.google_id = provider_id
        else:
            user.github_id = provider_id
            if github_username:
                user.github_username = github_username
            if github_access_token:
                user.github_token_encrypted = encrypt_secret(github_access_token)
        if avatar_url and not user.avatar_url:
            user.avatar_url = avatar_url

    apply_invite_if_valid(db, invite_code, user)
    db.commit()
    db.refresh(user)
    return user


@router.get("/providers", response_model=OAuthProvidersOut)
def get_providers():
    settings = get_settings()
    return OAuthProvidersOut(
        google=OAuthProviderStatus(enabled=settings.google_oauth_enabled, label="Google"),
        github=OAuthProviderStatus(enabled=settings.github_oauth_enabled, label="GitHub"),
    )


@router.get("/{provider}/login")
def oauth_login_start(
    provider: str,
    frontend_url: str | None = Query(default=None),
    invite_code: str | None = Query(default=None),
):
    safe_fe = _resolve_safe_frontend_url(frontend_url)
    state = create_oauth_state(
        provider=provider,
        mode="login",
        frontend_url=safe_fe,
        invite_code=invite_code.strip() if invite_code else None,
    )
    return RedirectResponse(url=_build_authorize_url(provider, state))


@router.post("/{provider}/link-url", response_model=OAuthLinkStartOut)
def oauth_link_start(
    provider: str,
    frontend_url: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
):
    safe_fe = _resolve_safe_frontend_url(frontend_url)
    state = create_oauth_state(
        provider=provider,
        mode="link",
        frontend_url=safe_fe,
        user_id=current_user.id,
    )
    return OAuthLinkStartOut(auth_url=_build_authorize_url(provider, state))


@router.post("/google/calendar-link-url", response_model=OAuthLinkStartOut)
def google_calendar_link_start(
    frontend_url: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
):
    safe_fe = _resolve_safe_frontend_url(frontend_url)
    state = create_oauth_state(
        provider="google",
        mode="calendar_link",
        frontend_url=safe_fe,
        user_id=current_user.id,
    )
    return OAuthLinkStartOut(auth_url=_build_authorize_url("google", state, include_calendar=True))


@router.get("/{provider}/callback")
def oauth_callback(
    provider: str,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    if error:
        return _error_redirect(settings.primary_frontend_url, f"OAuth cancelled: {error}")
    if not code or not state:
        return _error_redirect(settings.primary_frontend_url, "Missing OAuth code or state")

    try:
        state_data = verify_oauth_state(state, provider)
    except HTTPException as exc:
        return _error_redirect(settings.primary_frontend_url, str(exc.detail))

    frontend_url = _resolve_safe_frontend_url(state_data.get("frontend_url"))
    mode = state_data.get("mode", "login")
    link_user_id = state_data.get("user_id")
    invite_code = state_data.get("invite_code")

    try:
        with httpx.Client(timeout=15.0) as client:
            if provider == "google":
                tok_res = client.post(
                    "https://oauth2.googleapis.com/token",
                    data={
                        "code": code,
                        "client_id": settings.google_client_id,
                        "client_secret": settings.google_client_secret,
                        "redirect_uri": _callback_url("google"),
                        "grant_type": "authorization_code",
                    },
                )
                tok_res.raise_for_status()
                tok_json = tok_res.json()
                access_token = tok_json.get("access_token")
                refresh_token = tok_json.get("refresh_token")
                if not access_token:
                    return _error_redirect(frontend_url, "Google did not return an access token", mode)

                prof_res = client.get(
                    "https://openidconnect.googleapis.com/v1/userinfo",
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                prof_res.raise_for_status()
                prof = prof_res.json()
                email = prof.get("email") or ""
                if not email:
                    return _error_redirect(frontend_url, "Google account email is unavailable", mode)

                if mode == "calendar_link" and link_user_id is not None:
                    link_user = db.get(User, link_user_id)
                    if not link_user:
                        return _error_redirect(frontend_url, "Account not found", mode)
                    link_user.google_id = link_user.google_id or str(prof["sub"])
                    link_user.google_token_encrypted = encrypt_secret(access_token)
                    if refresh_token:
                        link_user.google_refresh_token_encrypted = encrypt_secret(refresh_token)
                    if prof.get("picture") and not link_user.avatar_url:
                        link_user.avatar_url = prof["picture"]
                    db.commit()
                    return RedirectResponse(url=f"{frontend_url}/meetings#calendar=connected")

                user = _upsert_or_link_user(
                    db,
                    provider="google",
                    provider_id=str(prof["sub"]),
                    email=email,
                    name=prof.get("name") or email.split("@")[0],
                    avatar_url=prof.get("picture") or "",
                    mode=mode,
                    link_user_id=link_user_id,
                    invite_code=invite_code,
                )

            elif provider == "github":
                tok_res = client.post(
                    "https://github.com/login/oauth/access_token",
                    data={
                        "client_id": settings.github_client_id,
                        "client_secret": settings.github_client_secret,
                        "code": code,
                        "redirect_uri": _callback_url("github"),
                    },
                    headers={"Accept": "application/json"},
                )
                tok_res.raise_for_status()
                access_token = tok_res.json().get("access_token")
                if not access_token:
                    return _error_redirect(frontend_url, "GitHub did not return an access token", mode)

                gh_headers = {
                    "Authorization": f"Bearer {access_token}",
                    "Accept": "application/vnd.github+json",
                    "User-Agent": "HackPulse-App",
                }
                prof_res = client.get("https://api.github.com/user", headers=gh_headers)
                prof_res.raise_for_status()
                prof = prof_res.json()
                email = prof.get("email") or ""
                if not email:
                    em_res = client.get("https://api.github.com/user/emails", headers=gh_headers)
                    if em_res.status_code == 200:
                        emails = em_res.json()
                        primary = next(
                            (e["email"] for e in emails if e.get("primary") and e.get("verified")),
                            None,
                        )
                        any_verified = next((e["email"] for e in emails if e.get("verified")), None)
                        email = primary or any_verified or ""
                if not email:
                    gh_login = prof.get("login") or str(prof["id"])
                    email = f"{gh_login}@users.noreply.github.com"

                user = _upsert_or_link_user(
                    db,
                    provider="github",
                    provider_id=str(prof["id"]),
                    email=email,
                    name=prof.get("name") or prof.get("login") or "GitHub Member",
                    avatar_url=prof.get("avatar_url") or "",
                    github_username=prof.get("login") or "",
                    github_access_token=access_token,
                    mode=mode,
                    link_user_id=link_user_id,
                    invite_code=invite_code,
                )
            else:
                return _error_redirect(frontend_url, "Unsupported provider", mode)
    except HTTPException as exc:
        return _error_redirect(frontend_url, str(exc.detail), mode)
    except httpx.HTTPError:
        return _error_redirect(frontend_url, f"Failed to verify with {provider.title()}", mode)

    if mode == "link":
        return RedirectResponse(url=f"{frontend_url}/team#linked={provider}")

    jwt_token = create_access_token(user.id, user.token_version)
    return RedirectResponse(url=f"{frontend_url}/auth/callback#token={jwt_token}")


@router.delete("/{provider}", response_model=UserBrief)
def disconnect_oauth(
    provider: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    has_password = bool(
        current_user.password_hash and not current_user.password_hash.startswith("!oauth:")
    )
    if provider == "google":
        if not current_user.google_id:
            return user_to_brief(current_user)  # type: ignore[return-value]
        if not has_password and not current_user.github_id:
            raise HTTPException(
                status_code=400,
                detail="Connect GitHub before disconnecting Google so you do not lose access.",
            )
        current_user.google_id = None
    elif provider == "github":
        if not current_user.github_id:
            return user_to_brief(current_user)  # type: ignore[return-value]
        if not has_password and not current_user.google_id:
            raise HTTPException(
                status_code=400,
                detail="Connect Google before disconnecting GitHub so you do not lose access.",
            )
        current_user.github_id = None
        current_user.github_username = ""
        current_user.github_token_encrypted = None
    else:
        raise HTTPException(status_code=404, detail="Unsupported provider")

    db.commit()
    db.refresh(current_user)
    return user_to_brief(current_user)  # type: ignore[return-value]
