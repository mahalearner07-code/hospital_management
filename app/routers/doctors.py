"""Doctor directory and slot availability."""

from datetime import date as date_type, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_admin
from ..models import Appointment, Doctor, User
from ..schemas import DoctorCreate, DoctorOut, DoctorUpdate
from ..utils import write_audit

router = APIRouter(prefix="/api/doctors", tags=["doctors"])

DAY_KEYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _slots_for(doctor: Doctor) -> list[str]:
    try:
        start_h, start_m = [int(x) for x in doctor.start_time.split(":")]
        end_h, end_m = [int(x) for x in doctor.end_time.split(":")]
    except (ValueError, AttributeError):
        return []
    cursor = datetime(2000, 1, 1, start_h, start_m)
    end = datetime(2000, 1, 1, end_h, end_m)
    step = timedelta(minutes=doctor.slot_minutes or 20)
    slots: list[str] = []
    while cursor < end:
        slots.append(cursor.strftime("%H:%M"))
        cursor += step
    return slots


@router.get("", response_model=list[DoctorOut])
def list_doctors(
    active_only: bool = False,
    department: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Doctor)
    if active_only:
        stmt = stmt.where(Doctor.is_active.is_(True))
    if department:
        stmt = stmt.where(Doctor.department == department)
    return db.scalars(stmt.order_by(Doctor.full_name)).all()


@router.get("/departments", response_model=list[str])
def departments(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return list(db.scalars(select(Doctor.department).distinct().order_by(Doctor.department)).all())


@router.get("/{doctor_id}/availability")
def availability(
    doctor_id: int,
    on_date: date_type = Query(alias="date"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")
    slots = _slots_for(doctor)
    working_day = DAY_KEYS[on_date.weekday()] in [d.strip() for d in doctor.available_days.split(",")]
    booked = set(
        db.scalars(
            select(Appointment.slot_time).where(
                Appointment.doctor_id == doctor_id,
                Appointment.appointment_date == on_date,
                Appointment.status.in_(["scheduled", "confirmed", "completed"]),
            )
        ).all()
    )
    return {
        "doctor_id": doctor_id,
        "date": on_date.isoformat(),
        "working_day": working_day,
        "available_days": doctor.available_days,
        "slots": [
            {"time": slot, "booked": slot in booked, "available": working_day and slot not in booked}
            for slot in slots
        ],
    }


@router.post("", response_model=DoctorOut, status_code=status.HTTP_201_CREATED)
def create_doctor(
    payload: DoctorCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    doctor = Doctor(**payload.model_dump(exclude={"email"}), email=str(payload.email) if payload.email else None)
    db.add(doctor)
    db.flush()
    write_audit(db, user, "create", "doctor", doctor.id, f"Added {doctor.full_name}", request)
    db.commit()
    db.refresh(doctor)
    return doctor


@router.put("/{doctor_id}", response_model=DoctorOut)
def update_doctor(
    doctor_id: int,
    payload: DoctorUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")
    data = payload.model_dump(exclude_unset=True)
    if "email" in data and data["email"] is not None:
        data["email"] = str(data["email"])
    for field, value in data.items():
        setattr(doctor, field, value)
    write_audit(db, user, "update", "doctor", doctor.id, f"Updated {doctor.full_name}", request)
    db.commit()
    db.refresh(doctor)
    return doctor


@router.delete("/{doctor_id}")
def delete_doctor(
    doctor_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    doctor = db.get(Doctor, doctor_id)
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")
    upcoming = db.scalar(
        select(func.count(Appointment.id)).where(
            Appointment.doctor_id == doctor_id,
            Appointment.appointment_date >= date_type.today(),
            Appointment.status.in_(["scheduled", "confirmed"]),
        )
    ) or 0
    if upcoming:
        doctor.is_active = False
        write_audit(db, user, "deactivate", "doctor", doctor.id, f"{doctor.full_name} deactivated (upcoming appointments)", request)
        db.commit()
        return {"message": f"Doctor has {upcoming} upcoming appointment(s), so the profile was deactivated instead of deleted.", "deactivated": True}
    db.delete(doctor)
    write_audit(db, user, "delete", "doctor", doctor_id, f"Removed {doctor.full_name}", request)
    db.commit()
    return {"message": "Doctor removed", "deactivated": False}
