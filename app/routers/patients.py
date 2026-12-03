"""Patient registration and management."""

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_admin
from ..models import Appointment, Bill, Doctor, Patient, QueueEntry, User
from ..schemas import (
    BillOut,
    PatientCreate,
    PatientListResponse,
    PatientOut,
    PatientUpdate,
)
from ..utils import as_float, next_patient_code, parse_service_items, write_audit

router = APIRouter(prefix="/api/patients", tags=["patients"])


def _duplicate_message(db: Session, payload: PatientCreate | PatientUpdate, exclude_id: int | None = None):
    if payload.mobile:
        stmt = select(Patient).where(Patient.mobile == payload.mobile)
        if exclude_id:
            stmt = stmt.where(Patient.id != exclude_id)
        existing = db.scalars(stmt).first()
        if existing:
            return f"Mobile {payload.mobile} is already registered to {existing.full_name} ({existing.patient_code})"
    if payload.full_name and payload.date_of_birth:
        stmt = select(Patient).where(
            func.lower(Patient.full_name) == payload.full_name.strip().lower(),
            Patient.date_of_birth == payload.date_of_birth,
        )
        if exclude_id:
            stmt = stmt.where(Patient.id != exclude_id)
        existing = db.scalars(stmt).first()
        if existing:
            return f"A patient named {existing.full_name} with this date of birth already exists ({existing.patient_code})"
    return None


@router.get("", response_model=PatientListResponse)
def list_patients(
    search: str | None = None,
    gender: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    sort: str = Query("recent", pattern="^(recent|name|oldest)$"),
    include_inactive: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = select(Patient)
    if not include_inactive:
        stmt = stmt.where(Patient.is_active.is_(True))
    if search:
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Patient.full_name).like(term),
                Patient.mobile.like(f"%{search.strip()}%"),
                func.lower(Patient.patient_code).like(term),
                func.lower(func.coalesce(Patient.email, "")).like(term),
            )
        )
    if gender:
        stmt = stmt.where(Patient.gender == gender)

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    if sort == "name":
        stmt = stmt.order_by(Patient.full_name.asc())
    elif sort == "oldest":
        stmt = stmt.order_by(Patient.created_at.asc())
    else:
        stmt = stmt.order_by(Patient.created_at.desc())

    items = db.scalars(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    return PatientListResponse(
        items=[PatientOut.model_validate(p) for p in items], total=total, page=page, page_size=page_size
    )


@router.post("", response_model=PatientOut, status_code=status.HTTP_201_CREATED)
def create_patient(
    payload: PatientCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    duplicate = _duplicate_message(db, payload)
    if duplicate:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=duplicate)

    age = payload.age
    if age is None and payload.date_of_birth:
        age = max(0, (func.current_date().type.python_type.today() - payload.date_of_birth).days // 365)

    patient = Patient(
        patient_code=next_patient_code(db),
        full_name=payload.full_name.strip(),
        date_of_birth=payload.date_of_birth,
        age=age,
        gender=payload.gender,
        mobile=payload.mobile,
        email=str(payload.email) if payload.email else None,
        address=payload.address,
        emergency_contact=payload.emergency_contact,
        blood_group=payload.blood_group,
        allergies=payload.allergies,
        notes=payload.notes,
    )
    db.add(patient)
    db.flush()
    write_audit(db, user, "create", "patient", patient.id, f"Registered {patient.full_name} ({patient.patient_code})", request)
    db.commit()
    db.refresh(patient)
    return patient


@router.get("/{patient_id}", response_model=PatientOut)
def get_patient(patient_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    return patient


@router.get("/{patient_id}/appointments")
def patient_appointments(
    patient_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    rows = db.execute(
        select(Appointment, Doctor.full_name)
        .join(Doctor, Doctor.id == Appointment.doctor_id, isouter=True)
        .where(Appointment.patient_id == patient_id)
        .order_by(Appointment.appointment_date.desc(), Appointment.slot_time.desc())
    ).all()
    return [
        {
            "id": appointment.id,
            "appointment_date": appointment.appointment_date,
            "slot_time": appointment.slot_time,
            "doctor_name": doctor_name,
            "department": appointment.department,
            "visit_type": appointment.visit_type,
            "status": appointment.status,
            "reason": appointment.reason,
        }
        for appointment, doctor_name in rows
    ]


@router.get("/{patient_id}/bills", response_model=list[BillOut])
def patient_bills(patient_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    bills = db.scalars(select(Bill).where(Bill.patient_id == patient_id).order_by(Bill.created_at.desc())).all()
    result = []
    for bill in bills:
        paid = sum(as_float(p.amount) for p in bill.payments)
        result.append(
            BillOut(
                id=bill.id,
                bill_number=bill.bill_number,
                patient_id=bill.patient_id,
                appointment_id=bill.appointment_id,
                doctor_id=bill.doctor_id,
                consultation_charge=as_float(bill.consultation_charge),
                service_charge=as_float(bill.service_charge),
                discount=as_float(bill.discount),
                total_amount=as_float(bill.total_amount),
                payment_status=bill.payment_status,
                notes=bill.notes,
                created_at=bill.created_at,
                service_items=parse_service_items(bill.service_items),
                paid_amount=round(paid, 2),
                balance=round(as_float(bill.total_amount) - paid, 2),
            )
        )
    return result


@router.put("/{patient_id}", response_model=PatientOut)
def update_patient(
    patient_id: int,
    payload: PatientUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    duplicate = _duplicate_message(db, payload, exclude_id=patient_id)
    if duplicate:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=duplicate)

    data = payload.model_dump(exclude_unset=True)
    if "email" in data and data["email"] is not None:
        data["email"] = str(data["email"])
    if "date_of_birth" in data and data["date_of_birth"] and "age" not in data:
        data["age"] = max(0, (__import__("datetime").date.today() - data["date_of_birth"]).days // 365)
    for field, value in data.items():
        setattr(patient, field, value)
    write_audit(db, user, "update", "patient", patient.id, f"Updated {patient.full_name}", request)
    db.commit()
    db.refresh(patient)
    return patient


@router.delete("/{patient_id}")
def deactivate_patient(
    patient_id: int,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    patient = db.get(Patient, patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    patient.is_active = not patient.is_active
    write_audit(
        db, user, "deactivate" if not patient.is_active else "activate", "patient", patient.id,
        f"{patient.full_name} marked {'inactive' if not patient.is_active else 'active'}", request,
    )
    db.commit()
    return {"message": "Patient record updated", "is_active": patient.is_active}
