"""Application factory for the MediDesk API + SPA host."""

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from .config import COOKIE_SECURE, FRONTEND_DIST
from .database import Base, SessionLocal, engine
from .routers import ALL_ROUTERS
from .seed import init_db

logger = logging.getLogger("medidesk")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        init_db(db)
    except Exception:  # pragma: no cover - startup diagnostics
        logger.exception("Database bootstrap failed")
        raise
    finally:
        db.close()
    logger.info("MediDesk ready")
    yield


def create_app() -> FastAPI:
    app = FastAPI(
        title="MediDesk API",
        description="Smart clinic reception management for a single clinic.",
        version="1.0.0",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"] if not COOKIE_SECURE else [],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
        if COOKIE_SECURE:
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        return response

    for router in ALL_ROUTERS:
        app.include_router(router)

    @app.get("/api/health", tags=["system"])
    def health():
        return {"status": "ok", "app": "MediDesk", "version": "1.0.0"}

    dist: Path = FRONTEND_DIST
    assets = dist / "assets"
    if assets.is_dir():
        from fastapi.staticfiles import StaticFiles

        app.mount("/assets", StaticFiles(directory=assets), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        index = dist / "index.html"
        candidate = (dist / full_path).resolve() if full_path else None
        if candidate and candidate.is_file() and dist.resolve() in candidate.parents:
            return FileResponse(candidate)
        if index.is_file():
            return FileResponse(index, headers={"Cache-Control": "no-cache"})
        return JSONResponse(
            {
                "detail": "Frontend build not found. Run `npm install && npm run build` inside frontend/.",
                "api_docs": "/api/docs",
            },
            status_code=200,
        )

    return app
