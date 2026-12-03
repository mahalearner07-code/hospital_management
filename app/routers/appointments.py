"""Appointment booking, rescheduling, cancellation and calendars."""

from datetime import date as date_type, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Appointment, Doctor, Patient, QueueEntry, User
from ..schemas import AppointmentCreate, AppointmentOut, AppointmentUpdate
from ..utils import next_token, today_local, write_audit

router = APIRouter(prefix="/api/appointments", tags=["appointments"])

BLOCKING_STATUSES = ("scheduled", "confirmed", "completed")


def _serialize(db: Session, rows) -> list[AppointmentOut]:
    out: list[AppointmentOut] = []
    for appointment, patient, doctor in rows:
        queue_entry = db.scalars(
            select(QueueEntry)
            .where(QueueEntry.appointment_id == appointment.id)
            .order_by(QueueEntry.id.desc())
        ).first()
        out.append(
            AppointmentOut(
                id=appointment.id,
                patient_id=appointment.patient_id,
                doctor_id=appointment.doctor_id,
                department=appointment.department,
                appointment_date=appointment.appointment_date,
                slot_time=appointment.slot_time,
                visit_type=appointment.visit_type,
                status=appointment.status,
                reason=appointment.reason,
                notes=appointment.notes,
                created_at=appointment.created_at,
                patient_name=patient.full_name if patient else None,
                patient_code=patient.patient_code if patient else None,
                patient_mobile=patient.mobile if patient else None,
                doctor_name=doctor.full_name if doctor else None,
                queue_token=queue_entry.token_no if queue_entry else None,
                queue_status=queue_entry.status if queue_entry else None,
            )
        )
    return out


def _base_query():
    return (
        select(Appointment, Patient, Doctor)
        .join(Patient, Patient.id == Appointment.patient_id, isouter=True)
        .join(Doctor, Doctor.id == Appointment.doctor_id, isouter=True)
    )


def _conflict(db: Session, doctor_id: int, on_date: date_type, slot_time: str, exclude_id: int | None = None):
    stmt = select(Appointment).where(
        Appointment.doctor_id == doctor_id,
        Appointment.appointment_date == on_date,
        Appointment.slot_time == slot_time,
        Appointment.status.in_(BLOCKING_STATUSES),
    )
    if exclude_id:
        stmt = stmt.where(Appointment.id != exclude_id)
    return db.scalars(stmt).first()


@router.get("", response_model=list[AppointmentOut])
def list_appointments(
    on_date: date_type | None = Query(default=None, alias="date"),
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    doctor_id: int | None = None,
    patient_id: int | None = None,
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = None,
    limit: int = Query(500, ge=1, le=2000),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = _base_query()
    if on_date:
        stmt = stmt.where(Appointment.appointment_date == on_date)
    if from_date:
        stmt = stmt.where(Appointment.appointment_date >= from_date)
    if to_date:
        stmt = stmt.where(Appointment.appointment_date <= to_date)
    if doctor_id:
        stmt = stmt.where(Appointment.doctor_id == doctor_id)
    if patient_id:
        stmt = stmt.where(Appointment.patient_id == patient_id)
    if status_filter:
        stmt = stmt.where(Appointment.status == status_filter)
    if search:
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(Patient.full_name.ilike(term), Patient.mobile.like(f"%{search.strip()}%"), Patient.patient_code.ilike(term))
        )
    stmt = stmt.order_by(Appointment.appointment_date.desc(), Appointment.slot_time.asc()).limit(limit)
    return _serialize(db, db.execute(stmt).all())


@router.get("/range")
def appointment_range(
    start: date_type = Query(...),
    end: date_type = Query(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    rows = db.execute(
        _base_query()
        .where(Appointment.appointment_date >= start, Appointment.appointment_date <= end)
        .order_by(Appointment.appointment_date, Appointment.slot_time)
    ).all()
    return _serialize(db, rows)


@router.post("", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def create_appointment(
    payload: AppointmentCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    patient = db.get(Patient, payload.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    doctor = db.get(Doctor, payload.doctor_id)
    if not doctor or not doctor.is_active:
        raise HTTPException(status_code=400, detail="Selected doctor is not available")

    if _conflict(db, doctor.id, payload.appointment_date, payload.slot_time):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{doctor.full_name} already has an appointment at {payload.slot_time} on {payload.appointment_date.strftime('%d %b %Y')}",
        )

    appointment = Appointment(
        patient_id=patient.id,
        doctor_id=doctor.id,
        department=doctor.department,
        appointment_date=payload.appointment_date,
        slot_time=payload.slot_time,
        visit_type=payload.visit_type,
        status="scheduled",
        reason=payload.reason,
        notes=payload.notes,
        created_by=user.id,
    )
    db.add(appointment)
    db.flush()

    if payload.add_to_queue:
        queue_date = payload.appointment_date
        db.add(
            QueueEntry(
                queue_date=queue_date,
                token_no=next_token(db, queue_date),
                patient_id=patient.id,
                doctor_id=doctor.id,
                appointment_id=appointment.id,
                status="waiting",
                priority="normal",
            )
        )

    write_audit(
        db, user, "create", "appointment", appointment.id,
        f"{patient.full_name} with {doctor.full_name} on {payload.appointment_date} {payload.slot_time}", request,
    )
    db.commit()
    db.refresh(appointment)
    return _serialize(db, [(appointment, patient, doctor)])[0]


@router.put("/{appointment_id}", response_model=AppointmentOut)
def update_appointment(
    appointment_id: int,
    payload: AppointmentUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found")

    data = payload.model_dump(exclude_unset=True)
    new_date = data.get("appointment_date", appointment.appointment_date)
    new_slot = data.get("slot_time", appointment.slot_time)
    new_doctor = data.get("doctor_id", appointment.doctor_id)
    new_status = data.get("status", appointment.status)

    if new_status in BLOCKING_STATUSES and (new_date, new_slot, new_doctor) != (
        appointment.appointment_date,
        appointment.slot_time,
        appointment.doctor_id,
    ):
        if _conflict(db, new_doctor, new_date, new_slot, exclude_id=appointment.id):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That slot is already booked for this doctor")

    if "doctor_id" in data and data["doctor_id"]:
        doctor = db.get(Doctor, data["doctor_id"])
        if not doctor:
            raise HTTPException(status_code=400, detail="Doctor not found")
        appointment.department = doctor.department

    for field, value in data.items():
        setattr(appointment, field, value)

    write_audit(
        db, user, "update", "appointment", appointment.id,
        f"status={appointment.status} date={appointment.appointment_date} slot={appointment.slot_time}", request,
    )
    db.commit()
    db.refresh(appointment)
    patient = db.get(Patient, appointment.patient_id)
    doctor = db.get(Doctor, appointment.doctor_id)
    return _serialize(db, [(appointment, patient, doctor)])[0]


@router.post("/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel_appointment(
    appointment_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appointment.status == "completed":
        raise HTTPException(status_code=400, detail="Completed appointments cannot be cancelled")
    appointment.status = "cancelled"
    for entry in db.scalars(select(QueueEntry).where(QueueEntry.appointment_id == appointment.id)).all():
        if entry.status in ("waiting", "called"):
            entry.status = "cancelled"
    write_audit(db, user, "cancel", "appointment", appointment.id, "Appointment cancelled", request)
    db.commit()
    db.refresh(appointment)
    return _serialize(db, [(appointment, db.get(Patient, appointment.patient_id), db.get(Doctor, appointment.doctor_id))])[0]


@router.post("/{appointment_id}/check-in")
def check_in(
    appointment_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    appointment = db.get(Appointment, appointment_id)
    if not appointment:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appointment.status == "cancelled":
        raise HTTPException(status_code=400, detail="Cancelled appointments cannot be checked in")
    existing = db.scalars(select(QueueEntry).where(QueueEntry.appointment_id == appointment.id)).first()
    if existing:
        return {"message": "Patient is already in today's queue", "token_no": existing.token_no, "queue_id": existing.id}
    queue_date = today_local()
    entry = QueueEntry(
        queue_date=queue_date,
        token_no=next_token(db, queue_date),
        patient_id=appointment.patient_id,
        doctor_id=appointment.doctor_id,
        appointment_id=appointment.id,
        status="waiting",
    )
    db.add(entry)
    appointment.status = "confirmed"
    write_audit(db, user, "check_in", "appointment", appointment.id, f"Queued with token {entry.token_no}", request)
    db.commit()
    db.refresh(entry)
    return {"message": "Patient added to queue", "token_no": entry.token_no, "queue_id": entry.id}


@router.get("/upcoming/today", response_model=list[AppointmentOut])
def todays_appointments(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    rows = db.execute(
        _base_query()
        .where(Appointment.appointment_date == today_local())
        .order_by(Appointment.slot_time)
    ).all()
    return _serialize(db, rows)


@router.get("/stats/week")
def week_stats(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = today_local()
    start = today - timedelta(days=6)
    rows = db.execute(
        select(Appointment.appointment_date, Appointment.status).where(
            Appointment.appointment_date >= start, Appointment.appointment_date <= today
        )
    ).all()
    buckets = {}
    for offset in range(7):
        day = start + timedelta(days=offset)
        buckets[day.isoformat()] = {"date": day.isoformat(), "total": 0, "completed": 0, "cancelled": 0}
    for appointment_date, status_value in rows:
        key = appointment_date.isoformat()
        if key not in buckets:
            continue
        buckets[key]["total"] += 1
        if status_value == "completed":
            buckets[key]["completed"] += 1
        if status_value in ("cancelled", "no_show"):
            buckets[key]["cancelled"] += 1
    return list(buckets.values())
