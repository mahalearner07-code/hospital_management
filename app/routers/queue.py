"""Live patient queue with daily token numbers and priority handling."""

from datetime import date as date_type, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Doctor, Patient, QueueEntry, User
from ..schemas import QueueCreate, QueueOut
from ..utils import next_token, today_local, write_audit

router = APIRouter(prefix="/api/queue", tags=["queue"])

ACTIVE = ("waiting", "called", "consulting")
TRANSITIONS = {
    "call": ("waiting", "called"),
    "start": ("called", "consulting"),
    "complete": ("consulting", "completed"),
    "cancel": ("waiting", "cancelled"),
}


def _serialize(db: Session, rows) -> list[QueueOut]:
    out = []
    for entry, patient, doctor in rows:
        out.append(
            QueueOut(
                id=entry.id,
                queue_date=entry.queue_date,
                token_no=entry.token_no,
                patient_id=entry.patient_id,
                doctor_id=entry.doctor_id,
                appointment_id=entry.appointment_id,
                status=entry.status,
                priority=entry.priority,
                notes=entry.notes,
                created_at=entry.created_at,
                called_at=entry.called_at,
                completed_at=entry.completed_at,
                patient_name=patient.full_name if patient else None,
                patient_code=patient.patient_code if patient else None,
                patient_mobile=patient.mobile if patient else None,
                doctor_name=doctor.full_name if doctor else None,
            )
        )
    return out


def _rows(db: Session, on_date: date_type, doctor_id: int | None = None):
    stmt = (
        select(QueueEntry, Patient, Doctor)
        .join(Patient, Patient.id == QueueEntry.patient_id, isouter=True)
        .join(Doctor, Doctor.id == QueueEntry.doctor_id, isouter=True)
        .where(QueueEntry.queue_date == on_date)
    )
    if doctor_id:
        stmt = stmt.where(QueueEntry.doctor_id == doctor_id)
    return db.execute(stmt.order_by(QueueEntry.token_no)).all()


@router.get("", response_model=list[QueueOut])
def list_queue(
    on_date: date_type | None = Query(default=None, alias="date"),
    doctor_id: int | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    return _serialize(db, _rows(db, on_date or today_local(), doctor_id))


@router.get("/stats")
def queue_stats(
    on_date: date_type | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    day = on_date or today_local()
    counts = dict(
        db.execute(
            select(QueueEntry.status, func.count(QueueEntry.id)).where(QueueEntry.queue_date == day).group_by(QueueEntry.status)
        ).all()
    )
    now_serving = db.scalars(
        select(QueueEntry)
        .where(QueueEntry.queue_date == day, QueueEntry.status.in_(("consulting", "called")))
        .order_by(QueueEntry.called_at.desc())
    ).first()
    return {
        "date": day.isoformat(),
        "waiting": counts.get("waiting", 0),
        "called": counts.get("called", 0),
        "consulting": counts.get("consulting", 0),
        "completed": counts.get("completed", 0),
        "cancelled": counts.get("cancelled", 0),
        "total": sum(counts.values()),
        "now_serving_token": now_serving.token_no if now_serving else None,
    }


@router.post("", response_model=QueueOut, status_code=201)
def add_to_queue(
    payload: QueueCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    patient = db.get(Patient, payload.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    if payload.doctor_id and not db.get(Doctor, payload.doctor_id):
        raise HTTPException(status_code=400, detail="Doctor not found")

    day = today_local()
    existing = db.scalars(
        select(QueueEntry).where(
            QueueEntry.queue_date == day,
            QueueEntry.patient_id == patient.id,
            QueueEntry.status.in_(ACTIVE),
        )
    ).first()
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"{patient.full_name} is already in the queue with token {existing.token_no}",
        )

    entry = QueueEntry(
        queue_date=day,
        token_no=next_token(db, day),
        patient_id=patient.id,
        doctor_id=payload.doctor_id,
        appointment_id=payload.appointment_id,
        priority=payload.priority,
        notes=payload.notes,
        status="waiting",
    )
    db.add(entry)
    db.flush()
    write_audit(
        db, user, "queue_add", "queue", entry.id,
        f"{patient.full_name} token {entry.token_no} ({entry.priority})", request,
    )
    db.commit()
    return _serialize(db, [(entry, patient, db.get(Doctor, entry.doctor_id) if entry.doctor_id else None)])[0]


@router.post("/{entry_id}/{action}", response_model=QueueOut)
def transition(
    entry_id: int,
    action: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if action not in TRANSITIONS:
        raise HTTPException(status_code=400, detail="Unsupported queue action")
    entry = db.get(QueueEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found")
    required_from, target = TRANSITIONS[action]
    if entry.status != required_from:
        raise HTTPException(
            status_code=400,
            detail=f"Token {entry.token_no} is '{entry.status}' and cannot be marked '{target}'",
        )
    entry.status = target
    now = datetime.now(timezone.utc)
    if action == "call":
        entry.called_at = now
    if action == "complete":
        entry.completed_at = now
    write_audit(db, user, f"queue_{action}", "queue", entry.id, f"Token {entry.token_no} -> {target}", request)
    db.commit()
    db.refresh(entry)
    return _serialize(db, [(entry, db.get(Patient, entry.patient_id), db.get(Doctor, entry.doctor_id) if entry.doctor_id else None)])[0]


@router.post("/call-next", response_model=QueueOut)
def call_next(request: Request, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    day = today_local()
    entry = db.scalars(
        select(QueueEntry)
        .where(QueueEntry.queue_date == day, QueueEntry.status == "waiting")
        .order_by((QueueEntry.priority == "emergency").desc(), QueueEntry.created_at.asc())
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="No patients waiting in the queue")
    entry.status = "called"
    entry.called_at = datetime.now(timezone.utc)
    write_audit(db, user, "queue_call_next", "queue", entry.id, f"Token {entry.token_no} called", request)
    db.commit()
    db.refresh(entry)
    return _serialize(db, [(entry, db.get(Patient, entry.patient_id), db.get(Doctor, entry.doctor_id) if entry.doctor_id else None)])[0]


@router.put("/{entry_id}/priority", response_model=QueueOut)
def set_priority(
    entry_id: int,
    priority: str,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if priority not in ("normal", "emergency"):
        raise HTTPException(status_code=400, detail="Priority must be normal or emergency")
    entry = db.get(QueueEntry, entry_id)
    if not entry:
        raise HTTPException(status_code=404, detail="Queue entry not found")
    entry.priority = priority
    write_audit(db, user, "queue_priority", "queue", entry.id, f"Token {entry.token_no} priority={priority}", request)
    db.commit()
    db.refresh(entry)
    return _serialize(db, [(entry, db.get(Patient, entry.patient_id), db.get(Doctor, entry.doctor_id) if entry.doctor_id else None)])[0]
