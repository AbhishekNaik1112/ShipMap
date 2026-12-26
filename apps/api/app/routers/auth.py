"""Authentication, account export/deletion, and GitHub OAuth hooks."""

from __future__ import annotations

import re
import secrets
from urllib.parse import urlencode, urlparse

import httpx
from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import MemoryCacheBackend, RedisCacheBackend
from app.config import Settings, get_settings
from app.database import get_db, utc_now
from app.dependencies import get_cache, get_current_user
from app.models import (
    CliSubmission,
    CodeSnapshot,
    Discussion,
    FsrsReviewCard,
    User,
    UserNote,
    UserProgress,
    UserWorkspace,
)
from app.schemas import (
    AuthUserResponse,
    CliSubmissionOut,
    FsrsCardOut,
    GithubOAuthStatusOut,
    LoginIn,
    NoteOut,
    ProgressOut,
    RegisterIn,
    SnapshotOut,
    UserOut,
    WorkspaceOut,
)
from app.security import (
    ApiError,
    clear_session_cookie,
    hash_password,
    set_session_cookie,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["auth"])

_OAUTH_STATE_TTL_SECONDS = 600


def _validate_redirect_to(redirect_to: str | None, settings: Settings) -> str | None:
    if redirect_to is None or not redirect_to.strip():
        return None
    target = redirect_to.strip()
    if target.startswith("/") and not target.startswith("//"):
        return target
    parsed = urlparse(target)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ApiError(400, "invalid_redirect_to", "Invalid redirect_to URL.")
    origin = f"{parsed.scheme.lower()}://{parsed.netloc.lower()}"
    allowed_origins = {o.rstrip("/").lower() for o in settings.cors_origins}
    if origin not in allowed_origins:
        raise ApiError(
            400,
            "invalid_redirect_to",
            "redirect_to origin is not in allowed CORS_ORIGINS.",
        )
    return target


def _sanitize_github_username(login: str, github_id: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "-", login).strip("-")
    if len(cleaned) < 3:
        cleaned = f"gh-{github_id}"
    return cleaned[:64]


def _disambiguate_github_username(sanitized_login: str, github_id: str) -> str:
    suffix = f"-gh-{github_id}"
    max_prefix = max(1, 64 - len(suffix))
    prefix = sanitized_login[:max_prefix].rstrip("-") or "gh"
    return f"{prefix}{suffix}"[:64]


@router.post("/register", response_model=AuthUserResponse, status_code=201)
async def register(
    payload: RegisterIn,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthUserResponse:
    existing = await db.execute(select(User).where(User.username == payload.username))
    if existing.scalar_one_or_none() is not None:
        raise ApiError(409, "username_taken", "Username is already registered.")

    now = utc_now()
    user = User(
        username=payload.username,
        password_hash=hash_password(payload.password),
        created_at=now,
        updated_at=now,
    )
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise ApiError(409, "username_taken", "Username is already registered.") from exc
    await db.refresh(user)

    set_session_cookie(response, user.id)
    return AuthUserResponse(user=UserOut.model_validate(user))


@router.post("/login", response_model=AuthUserResponse)
async def login(
    payload: LoginIn,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> AuthUserResponse:
    result = await db.execute(select(User).where(User.username == payload.username.strip()))
    user = result.scalar_one_or_none()
    if user is None:
        raise ApiError(401, "invalid_credentials", "Invalid username or password.")

    valid, updated_hash = verify_password(payload.password, user.password_hash)
    if not valid:
        raise ApiError(401, "invalid_credentials", "Invalid username or password.")

    if updated_hash is not None:
        user.password_hash = updated_hash
        user.updated_at = utc_now()
        await db.commit()
        await db.refresh(user)

    set_session_cookie(response, user.id)
    return AuthUserResponse(user=UserOut.model_validate(user))


@router.post("/logout")
async def logout(response: Response) -> dict[str, bool]:
    clear_session_cookie(response)
    return {"ok": True}


@router.get("/me", response_model=AuthUserResponse)
async def get_me(current_user: User = Depends(get_current_user)) -> AuthUserResponse:
    return AuthUserResponse(user=UserOut.model_validate(current_user))


@router.get("/export")
async def export_account(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    progress_rows = (
        await db.execute(
            select(UserProgress).where(UserProgress.user_id == current_user.id)
        )
    ).scalars().all()
    workspace_rows = (
        await db.execute(
            select(UserWorkspace).where(UserWorkspace.user_id == current_user.id)
        )
    ).scalars().all()
    snapshot_rows = (
        await db.execute(
            select(CodeSnapshot)
            .where(CodeSnapshot.user_id == current_user.id)
            .order_by(CodeSnapshot.created_at.desc())
        )
    ).scalars().all()
    note_rows = (
        await db.execute(select(UserNote).where(UserNote.user_id == current_user.id))
    ).scalars().all()
    fsrs_rows = (
        await db.execute(
            select(FsrsReviewCard).where(FsrsReviewCard.user_id == current_user.id)
        )
    ).scalars().all()
    cli_rows = (
        await db.execute(
            select(CliSubmission)
            .where(CliSubmission.user_id == current_user.id)
            .order_by(CliSubmission.created_at.desc())
        )
    ).scalars().all()
    discussion_rows = (
        await db.execute(
            select(Discussion)
            .where(Discussion.user_id == current_user.id)
            .order_by(Discussion.created_at.desc())
        )
    ).scalars().all()

    return {
        "schema_version": 1,
        "exported_at": utc_now().isoformat(),
        "user": UserOut.model_validate(current_user).model_dump(mode="json"),
        "progress": [
            ProgressOut.model_validate(row).model_dump(mode="json")
            for row in progress_rows
        ],
        "workspaces": [
            WorkspaceOut.model_validate(row).model_dump(mode="json")
            for row in workspace_rows
        ],
        "snapshots": [
            SnapshotOut.model_validate(row).model_dump(mode="json")
            for row in snapshot_rows
        ],
        "notes": [
            NoteOut.model_validate(row).model_dump(mode="json")
            for row in note_rows
        ],
        "fsrs_cards": [
            FsrsCardOut.model_validate(row).model_dump(mode="json")
            for row in fsrs_rows
        ],
        "cli_submissions": [
            CliSubmissionOut.model_validate(row).model_dump(mode="json")
            for row in cli_rows
        ],
        "discussions": [
            {
                "id": row.id,
                "exercise_slug": row.exercise_slug,
                "title": row.title,
                "body": row.body,
                "is_solution_showcase": row.is_solution_showcase,
                "upvote_count": row.upvote_count,
                "created_at": row.created_at.isoformat(),
                "updated_at": row.updated_at.isoformat(),
            }
            for row in discussion_rows
        ],
    }


@router.delete("/account")
async def delete_account(
    response: Response,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    user_id = current_user.id
    await db.delete(current_user)
    await db.commit()
    clear_session_cookie(response)
    return {"deleted": True, "user_id": user_id}


@router.get("/github/status", response_model=GithubOAuthStatusOut)
async def github_oauth_status() -> GithubOAuthStatusOut:
    settings = get_settings()
    if not settings.github_oauth_configured:
        return GithubOAuthStatusOut(configured=False, login_url=None)
    return GithubOAuthStatusOut(
        configured=True,
        login_url="/api/v1/auth/github/login",
    )


@router.get("/github/login")
async def github_oauth_login(
    mode: str | None = Query(default=None),
    redirect_to: str | None = Query(default=None),
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> Response:
    settings = get_settings()
    if not settings.github_oauth_configured:
        raise ApiError(
            503,
            "github_oauth_unconfigured",
            "GitHub OAuth is not configured on this server.",
        )

    validated_redirect = _validate_redirect_to(redirect_to, settings)
    state = secrets.token_urlsafe(32)
    await cache.set_json(
        f"oauth:github:state:{state}",
        {"redirect_to": validated_redirect},
        ttl_seconds=_OAUTH_STATE_TTL_SECONDS,
    )

    params = urlencode(
        {
            "client_id": settings.github_client_id,
            "redirect_uri": settings.github_redirect_uri,
            "scope": "read:user",
            "state": state,
        }
    )
    authorize_url = f"https://github.com/login/oauth/authorize?{params}"

    if mode == "json":
        from fastapi.responses import JSONResponse

        return JSONResponse(
            status_code=200,
            content={"authorize_url": authorize_url, "state": state},
        )
    return RedirectResponse(url=authorize_url, status_code=307)


@router.get("/github/callback")
async def github_oauth_callback(
    response: Response,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    db: AsyncSession = Depends(get_db),
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> Response:
    settings = get_settings()
    if not settings.github_oauth_configured:
        raise ApiError(
            503,
            "github_oauth_unconfigured",
            "GitHub OAuth is not configured on this server.",
        )

    if not code or not state:
        raise ApiError(400, "invalid_oauth_state", "Missing OAuth code or state.")

    state_payload = await cache.pop_json(f"oauth:github:state:{state}")
    if state_payload is None:
        raise ApiError(400, "invalid_oauth_state", "Invalid or expired OAuth state.")

    async with httpx.AsyncClient(timeout=15.0) as client:
        token_resp = await client.post(
            "https://github.com/login/oauth/access_token",
            headers={"Accept": "application/json"},
            data={
                "client_id": settings.github_client_id,
                "client_secret": settings.github_client_secret,
                "code": code,
                "redirect_uri": settings.github_redirect_uri,
            },
        )
        if token_resp.status_code >= 400:
            raise ApiError(502, "github_oauth_failed", "Failed to exchange GitHub OAuth code.")
        token_data = token_resp.json()
        access_token = token_data.get("access_token")
        if not access_token:
            raise ApiError(400, "github_oauth_failed", "GitHub OAuth did not return an access token.")

        profile_resp = await client.get(
            "https://api.github.com/user",
            headers={
                "Authorization": f"Bearer {access_token}",
                "Accept": "application/vnd.github+json",
            },
        )
        if profile_resp.status_code >= 400:
            raise ApiError(502, "github_oauth_failed", "Failed to fetch GitHub user profile.")
        profile = profile_resp.json()

    raw_github_id = profile.get("id")
    if raw_github_id is None:
        raise ApiError(502, "github_oauth_failed", "GitHub user profile missing id.")
    github_id = str(raw_github_id)
    github_login = str(profile.get("login") or f"gh-{github_id}")

    existing_gh = (
        await db.execute(select(User).where(User.github_id == github_id))
    ).scalar_one_or_none()
    now = utc_now()

    if existing_gh is not None:
        existing_gh.github_username = github_login[:64]
        existing_gh.updated_at = now
        user = existing_gh
    else:
        sanitized = _sanitize_github_username(github_login, github_id)
        conflict = (
            await db.execute(select(User).where(User.username == sanitized))
        ).scalar_one_or_none()
        username = (
            _disambiguate_github_username(sanitized, github_id)
            if conflict is not None
            else sanitized
        )
        user = User(
            username=username,
            password_hash=None,
            github_id=github_id,
            github_username=github_login[:64],
            created_at=now,
            updated_at=now,
        )
        db.add(user)

    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        existing_gh = (
            await db.execute(select(User).where(User.github_id == github_id))
        ).scalar_one_or_none()
        if existing_gh is not None:
            user = existing_gh
            user.github_username = github_login[:64]
            user.updated_at = utc_now()
            await db.commit()
        else:
            sanitized = _sanitize_github_username(github_login, github_id)
            user = User(
                username=_disambiguate_github_username(sanitized, github_id),
                password_hash=None,
                github_id=github_id,
                github_username=github_login[:64],
                created_at=now,
                updated_at=now,
            )
            db.add(user)
            await db.commit()
    await db.refresh(user)

    redirect_to = state_payload.get("redirect_to") if isinstance(state_payload, dict) else None
    if redirect_to:
        redirect_resp = RedirectResponse(url=str(redirect_to), status_code=302)
        set_session_cookie(redirect_resp, user.id, settings)
        return redirect_resp

    from fastapi.responses import JSONResponse

    json_resp = JSONResponse(
        status_code=200,
        content={"user": UserOut.model_validate(user).model_dump(mode="json")},
    )
    set_session_cookie(json_resp, user.id, settings)
    return json_resp
