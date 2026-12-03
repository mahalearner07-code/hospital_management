"""Runtime configuration for MediDesk (environment driven, no secrets in code)."""

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("DATA_DIR") or (BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

FRONTEND_DIST = Path(os.environ.get("FRONTEND_DIST") or (BASE_DIR / "frontend" / "dist"))


def normalize_database_url(url: str) -> str:
    """Accept the URLs hosting providers hand out and map them to a pure-python driver."""
    if url.startswith("postgres://"):
        return "postgresql+pg8000://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+pg8000://" + url[len("postgresql://") :]
    return url


DATABASE_URL = normalize_database_url(
    os.environ.get("DATABASE_URL") or f"sqlite:///{DATA_DIR / 'medidesk.db'}"
)

SESSION_HOURS = int(os.environ.get("SESSION_HOURS") or "12")
COOKIE_NAME = os.environ.get("SESSION_COOKIE_NAME") or "medidesk_session"
COOKIE_SECURE = (os.environ.get("COOKIE_SECURE") or "false").strip().lower() == "true"

# Demo accounts created on first boot. Override in production (Settings -> Environment variables).
SEED_ADMIN_USERNAME = os.environ.get("SEED_ADMIN_USERNAME") or "admin"
SEED_ADMIN_PASSWORD = os.environ.get("SEED_ADMIN_PASSWORD") or "Admin@12345"
SEED_RECEPTION_USERNAME = os.environ.get("SEED_RECEPTION_USERNAME") or "reception"
SEED_RECEPTION_PASSWORD = os.environ.get("SEED_RECEPTION_PASSWORD") or "Recept@12345"
SEED_SAMPLE_DATA = (os.environ.get("SEED_SAMPLE_DATA") or "true").strip().lower() != "false"
