"""ShipMap FastAPI backend entrypoint."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.database import dispose_engines, init_db
from app.routers import (
    auth,
    cli,
    curriculum,
    discussions,
    execute,
    health,
    notes,
    progress,
    review,
    workspaces,
)
from app.security import ApiError

SERVICE_INFO = {
    "name": "shipmap-api",
    "version": "0.2.0",
    "phase": "phase-3",
    "status": "active",
}


def get_status() -> dict[str, str]:
    """Return service metadata."""
    return dict(SERVICE_INFO)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    await init_db()
    try:
        yield
    finally:
        await dispose_engines()


def create_app() -> FastAPI:
    settings = get_settings()
    application = FastAPI(
        title="ShipMap API",
        version="0.2.0",
        description="ShipMap backend for auth, guest-to-account sync, FSRS-4.5 review, sandbox proxy, CLI receipts, and discussions.",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.exception_handler(ApiError)
    async def _handle_api_error(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail, "code": exc.code, **exc.extra},
            headers=exc.headers,
        )

    prefix = "/api/v1"
    application.include_router(health.router, prefix=prefix)
    application.include_router(auth.router, prefix=prefix)
    # Register discussions BEFORE curriculum so /exercises/{slug:path}/discussions matches first.
    application.include_router(discussions.router, prefix=prefix)
    application.include_router(curriculum.router, prefix=prefix)
    application.include_router(workspaces.router, prefix=prefix)
    application.include_router(progress.router, prefix=prefix)
    application.include_router(notes.router, prefix=prefix)
    application.include_router(review.router, prefix=prefix)
    application.include_router(execute.router, prefix=prefix)
    application.include_router(cli.router, prefix=prefix)

    return application


app = create_app()
