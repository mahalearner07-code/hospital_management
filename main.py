"""MediDesk API entrypoint.

Run locally:  uvicorn main:app --reload --port 8000
Production:   uvicorn main:app --host 0.0.0.0 --port $PORT
"""

from app import create_app

app = create_app()
