"""Router registry."""

from .appointments import router as appointments_router
from .auth import router as auth_router
from .bills import router as bills_router
from .dashboard import router as dashboard_router
from .doctors import router as doctors_router
from .patients import router as patients_router
from .queue import router as queue_router
from .reports import router as reports_router
from .settings import router as settings_router

ALL_ROUTERS = [
    auth_router,
    dashboard_router,
    patients_router,
    doctors_router,
    appointments_router,
    queue_router,
    bills_router,
    reports_router,
    settings_router,
]
