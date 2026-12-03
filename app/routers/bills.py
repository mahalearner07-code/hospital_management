"""Billing, payments and daily collection summary."""

from datetime import date as date_type, datetime, time, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Bill, Doctor, Patient, Payment, User
from ..schemas import (
    BillCreate,
    BillListResponse,
    BillOut,
    BillUpdate,
    PaymentCreate,
    PaymentOut,
    ServiceItem,
)
from ..utils import as_float, next_bill_number, parse_service_items, serialize_service_items, today_local, write_audit

router = APIRouter(prefix="/api/bills", tags=["bills"])


def _serialize(bill: Bill, patient: Patient | None, doctor: Doctor | None) -> BillOut:
    paid = round(sum(as_float(p.amount) for p in bill.payments), 2)
    total = as_float(bill.total_amount)
    return BillOut(
        id=bill.id,
        bill_number=bill.bill_number,
        patient_id=bill.patient_id,
        appointment_id=bill.appointment_id,
        doctor_id=bill.doctor_id,
        consultation_charge=as_float(bill.consultation_charge),
        service_charge=as_float(bill.service_charge),
        discount=as_float(bill.discount),
        total_amount=total,
        payment_status=bill.payment_status,
        notes=bill.notes,
        created_at=bill.created_at,
        patient_name=patient.full_name if patient else None,
        patient_code=patient.patient_code if patient else None,
        patient_mobile=patient.mobile if patient else None,
        doctor_name=doctor.full_name if doctor else None,
        service_items=[ServiceItem(**item) for item in parse_service_items(bill.service_items)],
        paid_amount=paid,
        balance=round(total - paid, 2),
        payments=[PaymentOut.model_validate(p) for p in bill.payments],
    )


def _recalculate(bill: Bill) -> None:
    items = parse_service_items(bill.service_items)
    service_total = round(sum(float(item.get("amount", 0)) for item in items), 2)
    bill.service_charge = service_total
    gross = as_float(bill.consultation_charge) + service_total
    total = max(0.0, round(gross - as_float(bill.discount), 2))
    bill.total_amount = total
    paid = round(sum(as_float(p.amount) for p in bill.payments), 2)
    if paid <= 0:
        bill.payment_status = "pending"
    elif paid + 0.01 < total:
        bill.payment_status = "partial"
    else:
        bill.payment_status = "paid"


@router.get("", response_model=BillListResponse)
def list_bills(
    on_date: date_type | None = Query(default=None, alias="date"),
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    payment_status: str | None = Query(default=None, alias="status"),
    search: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    stmt = (
        select(Bill, Patient, Doctor)
        .join(Patient, Patient.id == Bill.patient_id, isouter=True)
        .join(Doctor, Doctor.id == Bill.doctor_id, isouter=True)
    )
    if on_date:
        start = datetime.combine(on_date, time.min, tzinfo=timezone.utc)
        end = datetime.combine(on_date, time.max, tzinfo=timezone.utc)
        stmt = stmt.where(Bill.created_at >= start, Bill.created_at <= end)
    if from_date:
        stmt = stmt.where(Bill.created_at >= datetime.combine(from_date, time.min, tzinfo=timezone.utc))
    if to_date:
        stmt = stmt.where(Bill.created_at <= datetime.combine(to_date, time.max, tzinfo=timezone.utc))
    if payment_status:
        stmt = stmt.where(Bill.payment_status == payment_status)
    if search:
        term = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(
                func.lower(Bill.bill_number).like(term),
                func.lower(Patient.full_name).like(term),
                Patient.mobile.like(f"%{search.strip()}%"),
                func.lower(Patient.patient_code).like(term),
            )
        )
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.execute(
        stmt.order_by(Bill.created_at.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return BillListResponse(
        items=[_serialize(bill, patient, doctor) for bill, patient, doctor in rows],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/summary")
def daily_summary(
    on_date: date_type | None = Query(default=None, alias="date"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    day = on_date or today_local()
    start = datetime.combine(day, time.min, tzinfo=timezone.utc)
    end = datetime.combine(day, time.max, tzinfo=timezone.utc)
    bills = db.scalars(select(Bill).where(Bill.created_at >= start, Bill.created_at <= end)).all()
    payments = db.scalars(select(Payment).where(Payment.paid_at >= start, Payment.paid_at <= end)).all()
    by_method: dict[str, float] = {"cash": 0.0, "upi": 0.0, "card": 0.0}
    for payment in payments:
        by_method[payment.method] = round(by_method.get(payment.method, 0.0) + as_float(payment.amount), 2)
    billed = round(sum(as_float(b.total_amount) for b in bills), 2)
    collected = round(sum(by_method.values()), 2)
    return {
        "date": day.isoformat(),
        "bills_count": len(bills),
        "billed_amount": billed,
        "collected_amount": collected,
        "pending_amount": round(max(0.0, billed - collected), 2),
        "by_method": by_method,
        "paid_bills": sum(1 for b in bills if b.payment_status == "paid"),
        "pending_bills": sum(1 for b in bills if b.payment_status != "paid"),
    }


@router.get("/{bill_id}", response_model=BillOut)
def get_bill(bill_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    bill = db.get(Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    return _serialize(bill, db.get(Patient, bill.patient_id), db.get(Doctor, bill.doctor_id) if bill.doctor_id else None)


@router.post("", response_model=BillOut, status_code=status.HTTP_201_CREATED)
def create_bill(
    payload: BillCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    patient = db.get(Patient, payload.patient_id)
    if not patient:
        raise HTTPException(status_code=404, detail="Patient not found")
    doctor = db.get(Doctor, payload.doctor_id) if payload.doctor_id else None
    items_json, service_total = serialize_service_items(payload.service_items)
    gross = payload.consultation_charge + service_total
    if payload.discount > gross:
        raise HTTPException(status_code=400, detail="Discount cannot exceed the bill amount")

    bill = Bill(
        bill_number=next_bill_number(db),
        patient_id=patient.id,
        appointment_id=payload.appointment_id,
        doctor_id=doctor.id if doctor else None,
        consultation_charge=payload.consultation_charge,
        service_charge=service_total,
        discount=payload.discount,
        total_amount=round(gross - payload.discount, 2),
        payment_status="pending",
        service_items=items_json,
        notes=payload.notes,
        created_by=user.id,
    )
    db.add(bill)
    db.flush()
    write_audit(db, user, "create", "bill", bill.id, f"{bill.bill_number} for {patient.full_name}: {bill.total_amount}", request)
    db.commit()
    db.refresh(bill)
    return _serialize(bill, patient, doctor)


@router.put("/{bill_id}", response_model=BillOut)
def update_bill(
    bill_id: int,
    payload: BillUpdate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    bill = db.get(Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    data = payload.model_dump(exclude_unset=True)
    if "service_items" in data and data["service_items"] is not None:
        items_json, _ = serialize_service_items(payload.service_items or [])
        bill.service_items = items_json
    if "consultation_charge" in data and data["consultation_charge"] is not None:
        bill.consultation_charge = data["consultation_charge"]
    if "discount" in data and data["discount"] is not None:
        bill.discount = data["discount"]
    if "notes" in data:
        bill.notes = data["notes"]
    _recalculate(bill)
    if as_float(bill.discount) > as_float(bill.consultation_charge) + as_float(bill.service_charge):
        raise HTTPException(status_code=400, detail="Discount cannot exceed the bill amount")
    write_audit(db, user, "update", "bill", bill.id, f"{bill.bill_number} updated", request)
    db.commit()
    db.refresh(bill)
    return _serialize(bill, db.get(Patient, bill.patient_id), db.get(Doctor, bill.doctor_id) if bill.doctor_id else None)


@router.post("/{bill_id}/payments", response_model=BillOut)
def record_payment(
    bill_id: int,
    payload: PaymentCreate,
    request: Request,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    bill = db.get(Bill, bill_id)
    if not bill:
        raise HTTPException(status_code=404, detail="Bill not found")
    paid = round(sum(as_float(p.amount) for p in bill.payments), 2)
    balance = round(as_float(bill.total_amount) - paid, 2)
    if balance <= 0:
        raise HTTPException(status_code=400, detail="This bill is already fully paid")
    if payload.amount > balance + 0.01:
        raise HTTPException(status_code=400, detail=f"Payment exceeds the outstanding balance of {balance:.2f}")

    payment = Payment(
        bill_id=bill.id,
        amount=payload.amount,
        method=payload.method,
        reference=payload.reference,
        received_by=user.id,
        paid_at=datetime.now(timezone.utc),
    )
    db.add(payment)
    db.flush()
    db.refresh(bill)
    _recalculate(bill)
    write_audit(db, user, "payment", "bill", bill.id, f"{payload.method} {payload.amount} on {bill.bill_number}", request)
    db.commit()
    db.refresh(bill)
    return _serialize(bill, db.get(Patient, bill.patient_id), db.get(Doctor, bill.doctor_id) if bill.doctor_id else None)
