"""Clinic profile settings, global search, audit trail and staff accounts."""

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_admin
from ..models import Appointment, AuditLog, Bill, Doctor, Patient, User
from ..schemas import AuditLogOut, SettingsOut, SettingsUpdate, UserOut
from ..security import hash_password
from ..utils import as_float, get_settings_row, write_audit
from pydantic import BaseModel, EmailStr, Field

router = APIRouter(prefix="/api", tags=["settings"])


class UserCreateRequest(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=8, max_length=128)
    role: str = Field(pattern="^(admin|receptionist)$")


class UserUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    role: str | None = Field(default=None, pattern="^(admin|receptionist)$")
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)


@router.get("/settings", response_model=SettingsOut)
def read_settings(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    return get_settings_row(db)


@router.put("/settings", response_model=SettingsOut)
def update_settings(
    payload: SettingsUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    row = get_settings_row(db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(row, field, value)
    write_audit(db, user, "settings.update", "clinic_settings", row.id, "Clinic profile updated", request)
    db.commit()
    db.refresh(row)
    return row


@router.get("/search")
def global_search(
    q: str = Query(min_length=2, max_length=80),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    term = f"%{q.strip()}%"
    patients = db.scalars(
        select(Patient)
        .where(
            or_(
                Patient.full_name.ilike(term),
                Patient.patient_code.ilike(term),
                Patient.mobile.ilike(term),
            )
        )
        .order_by(Patient.full_name)
        .limit(6)
    ).all()
    doctors = db.scalars(
        select(Doctor)
        .where(or_(Doctor.full_name.ilike(term), Doctor.department.ilike(term), Doctor.specialization.ilike(term)))
        .limit(4)
    ).all()
    appointments = db.execute(
        select(Appointment, Patient, Doctor)
        .join(Patient, Patient.id == Appointment.patient_id)
        .join(Doctor, Doctor.id == Appointment.doctor_id, isouter=True)
        .where(or_(Patient.full_name.ilike(term), Patient.patient_code.ilike(term)))
        .order_by(Appointment.appointment_date.desc())
        .limit(4)
    ).all()
    bills = db.execute(
        select(Bill, Patient)
        .join(Patient, Patient.id == Bill.patient_id, isouter=True)
        .where(
            or_(
                Bill.bill_number.ilike(term),
                Patient.full_name.ilike(term),
                Patient.mobile.ilike(term),
                Patient.patient_code.ilike(term),
            )
        )
        .order_by(Bill.id.desc())
        .limit(4)
    ).all()
    return {
        "query": q,
        "patients": [
            {
                "id": p.id,
                "patient_code": p.patient_code,
                "full_name": p.full_name,
                "mobile": p.mobile,
                "gender": p.gender,
                "age": p.age,
            }
            for p in patients
        ],
        "doctors": [
            {
                "id": d.id,
                "full_name": d.full_name,
                "department": d.department,
                "specialization": d.specialization,
                "is_active": d.is_active,
            }
            for d in doctors
        ],
        "appointments": [
            {
                "id": a.id,
                "patient_name": p.full_name,
                "patient_code": p.patient_code,
                "appointment_date": a.appointment_date.isoformat(),
                "slot_time": a.slot_time,
                "status": a.status,
                "doctor_name": d.full_name if d else None,
            }
            for a, p, d in appointments
        ],
        "bills": [
            {
                "id": b.id,
                "bill_number": b.bill_number,
                "patient_name": p.full_name if p else None,
                "total_amount": as_float(b.total_amount),
                "payment_status": b.payment_status,
            }
            for b, p in bills
        ],
    }


@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    action: str | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    stmt = select(AuditLog)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    rows = db.scalars(stmt.order_by(AuditLog.id.desc()).offset(offset).limit(limit)).all()
    total = len(db.scalars(select(AuditLog.id)).all())
    return {"items": [AuditLogOut.model_validate(row) for row in rows], "total": total}


@router.get("/users", response_model=list[UserOut])
def list_users(db: Session = Depends(get_db), user: User = Depends(require_admin)):
    return db.scalars(select(User).order_by(User.username)).all()


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    existing = db.scalars(select(User).where(User.username == payload.username.strip().lower())).first()
    if existing:
        raise HTTPException(status_code=409, detail="That username is already taken")
    new_user = User(
        username=payload.username.strip().lower(),
        full_name=payload.full_name.strip(),
        role=payload.role,
        password_hash=hash_password(payload.password),
    )
    db.add(new_user)
    db.flush()
    write_audit(db, user, "user.create", "users", new_user.id, f"{new_user.username} ({new_user.role})", request)
    db.commit()
    db.refresh(new_user)
    return new_user


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(require_admin),
):
    target = db.get(User, user_id)
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target.id == user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own account")
    data = payload.model_dump(exclude_unset=True)
    password = data.pop("password", None)
    for field, value in data.items():
        setattr(target, field, value)
    if password:
        target.password_hash = hash_password(password)
    write_audit(db, user, "user.update", "users", target.id, f"Updated {target.username}", request)
    db.commit()
    db.refresh(target)
    return target
