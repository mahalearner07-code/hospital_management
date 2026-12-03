"""Shared helpers: code generators, serializers and audit logging."""

import json
import os
from datetime import date, datetime, time, timedelta, timezone

from fastapi import Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import COOKIE_NAME
from .models import AuditLog, Bill, ClinicSettings, Patient, QueueEntry, User


# The clinic operates on IST by default; timestamps are stored in UTC.
CLINIC_TZ = timezone(timedelta(minutes=int(os.environ.get("CLINIC_UTC_OFFSET_MINUTES") or "330")))


def now_clinic() -> datetime:
    return datetime.now(CLINIC_TZ)


def today_local() -> date:
    return now_clinic().date()


def day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    """Return naive UTC datetimes covering the clinic-local calendar day."""
    start = datetime.combine(day, time.min, tzinfo=CLINIC_TZ).astimezone(timezone.utc).replace(tzinfo=None)
    end = datetime.combine(day, time.max, tzinfo=CLINIC_TZ).astimezone(timezone.utc).replace(tzinfo=None)
    return start, end


def as_float(value) -> float:
    return float(value or 0)


def get_settings_row(db: Session) -> ClinicSettings:
    row = db.scalars(select(ClinicSettings).limit(1)).first()
    if row is None:
        from .security import generate_secret

        row = ClinicSettings(clinic_name="MediDesk Clinic", session_secret=generate_secret())
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def next_patient_code(db: Session) -> str:
    year = today_local().year
    prefix = f"MD-{year}-"
    last = db.scalars(
        select(Patient.patient_code).where(Patient.patient_code.like(f"{prefix}%")).order_by(Patient.id.desc())
    ).first()
    serial = 1
    if last:
        try:
            serial = int(last.split("-")[-1]) + 1
        except ValueError:
            serial = (db.scalar(select(func.count(Patient.id))) or 0) + 1
    code = f"{prefix}{serial:04d}"
    while db.scalars(select(Patient.id).where(Patient.patient_code == code)).first():
        serial += 1
        code = f"{prefix}{serial:04d}"
    return code


def next_bill_number(db: Session) -> str:
    stamp = today_local().strftime("%Y%m%d")
    prefix = f"INV-{stamp}-"
    count = db.scalar(select(func.count(Bill.id)).where(Bill.bill_number.like(f"{prefix}%"))) or 0
    serial = count + 1
    number = f"{prefix}{serial:04d}"
    while db.scalars(select(Bill.id).where(Bill.bill_number == number)).first():
        serial += 1
        number = f"{prefix}{serial:04d}"
    return number


def next_token(db: Session, queue_date: date) -> int:
    highest = db.scalar(
        select(func.max(QueueEntry.token_no)).where(QueueEntry.queue_date == queue_date)
    )
    return int(highest or 0) + 1


def parse_service_items(raw: str | None) -> list[dict]:
    if not raw:
        return []
    try:
        data = json.loads(raw)
        return data if isinstance(data, list) else []
    except (json.JSONDecodeError, TypeError):
        return []


def serialize_service_items(items: list) -> tuple[str, float]:
    payload = []
    total = 0.0
    for item in items or []:
        name = getattr(item, "name", None) or (item.get("name") if isinstance(item, dict) else None)
        amount = getattr(item, "amount", None) or (item.get("amount") if isinstance(item, dict) else 0)
        if not name:
            continue
        amount = float(amount or 0)
        payload.append({"name": str(name)[:80], "amount": round(amount, 2)})
        total += amount
    return json.dumps(payload), round(total, 2)


def client_ip(request: Request) -> str | None:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:60]
    return request.client.host if request.client else None


def write_audit(
    db: Session,
    user: User | None,
    action: str,
    entity: str,
    entity_id: str | int | None = None,
    details: str | None = None,
    request: Request | None = None,
) -> None:
    db.add(
        AuditLog(
            user_id=user.id if user else None,
            username=user.username if user else None,
            action=action,
            entity=entity,
            entity_id=str(entity_id) if entity_id is not None else None,
            details=details,
            ip_address=client_ip(request) if request else None,
            created_at=datetime.now(timezone.utc),
        )
    )


def session_cookie_name() -> str:
    return COOKIE_NAME
