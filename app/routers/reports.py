"""Reports and analytics with CSV export."""

import csv
import io
from datetime import date as date_type, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Appointment, Bill, Doctor, Patient, Payment, User
from ..utils import as_float, day_bounds_utc, today_local

router = APIRouter(prefix="/api/reports", tags=["reports"])


def _range(from_date: date_type | None, to_date: date_type | None) -> tuple[date_type, date_type]:
    end = to_date or today_local()
    start = from_date or (end - timedelta(days=29))
    if start > end:
        raise HTTPException(status_code=400, detail="Start date must be before end date")
    return start, end


@router.get("/registrations")
def registrations(
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    start_dt = day_bounds_utc(start)[0]
    end_dt = day_bounds_utc(end)[1]
    rows = db.execute(
        select(Patient.created_at).where(Patient.created_at >= start_dt, Patient.created_at <= end_dt)
    ).all()
    buckets = {}
    cursor = start
    while cursor <= end:
        buckets[cursor.isoformat()] = 0
        cursor += timedelta(days=1)
    for (created_at,) in rows:
        key = created_at.date().isoformat()
        if key in buckets:
            buckets[key] += 1
        else:
            # Stored timestamps are UTC; shift into the clinic day for bucketing.
            shifted = (created_at + timedelta(minutes=330)).date().isoformat()
            if shifted in buckets:
                buckets[shifted] += 1
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "total": len(rows),
        "daily": [{"date": key, "count": value} for key, value in buckets.items()],
    }


@router.get("/appointments")
def appointment_report(
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    rows = db.execute(
        select(Appointment.appointment_date, Appointment.status, Appointment.department).where(
            Appointment.appointment_date >= start, Appointment.appointment_date <= end
        )
    ).all()
    buckets: dict[str, dict] = {}
    cursor = start
    while cursor <= end:
        buckets[cursor.isoformat()] = {
            "date": cursor.isoformat(),
            "total": 0,
            "completed": 0,
            "cancelled": 0,
            "scheduled": 0,
        }
        cursor += timedelta(days=1)
    by_status: dict[str, int] = {}
    by_department: dict[str, int] = {}
    for appointment_date, status_value, department in rows:
        key = appointment_date.isoformat()
        if key in buckets:
            buckets[key]["total"] += 1
            if status_value == "completed":
                buckets[key]["completed"] += 1
            elif status_value in ("cancelled", "no_show"):
                buckets[key]["cancelled"] += 1
            else:
                buckets[key]["scheduled"] += 1
        by_status[status_value] = by_status.get(status_value, 0) + 1
        by_department[department] = by_department.get(department, 0) + 1
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "total": len(rows),
        "daily": list(buckets.values()),
        "by_status": [{"status": key, "count": value} for key, value in sorted(by_status.items())],
        "by_department": [
            {"department": key, "count": value} for key, value in sorted(by_department.items(), key=lambda x: -x[1])
        ],
    }


@router.get("/doctors")
def doctor_report(
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    doctors = db.scalars(select(Doctor).order_by(Doctor.full_name)).all()
    appointment_counts = dict(
        db.execute(
            select(Appointment.doctor_id, func.count(Appointment.id))
            .where(Appointment.appointment_date >= start, Appointment.appointment_date <= end)
            .group_by(Appointment.doctor_id)
        ).all()
    )
    completed_counts = dict(
        db.execute(
            select(Appointment.doctor_id, func.count(Appointment.id))
            .where(
                Appointment.appointment_date >= start,
                Appointment.appointment_date <= end,
                Appointment.status == "completed",
            )
            .group_by(Appointment.doctor_id)
        ).all()
    )
    revenue = dict(
        db.execute(
            select(Bill.doctor_id, func.sum(Bill.total_amount))
            .where(Bill.created_at >= day_bounds_utc(start)[0], Bill.created_at <= day_bounds_utc(end)[1])
            .group_by(Bill.doctor_id)
        ).all()
    )
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "items": [
            {
                "doctor_id": doctor.id,
                "doctor_name": doctor.full_name,
                "department": doctor.department,
                "specialization": doctor.specialization,
                "is_active": doctor.is_active,
                "appointments": appointment_counts.get(doctor.id, 0),
                "completed": completed_counts.get(doctor.id, 0),
                "revenue": round(as_float(revenue.get(doctor.id, 0)), 2),
            }
            for doctor in doctors
        ],
    }


@router.get("/revenue")
def revenue_report(
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    group: str = Query(default="day", pattern="^(day|month)$"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    bills = db.execute(
        select(Bill.created_at, Bill.total_amount).where(
            Bill.created_at >= day_bounds_utc(start)[0], Bill.created_at <= day_bounds_utc(end)[1]
        )
    ).all()
    payments = db.execute(
        select(Payment.paid_at, Payment.amount, Payment.method).where(
            Payment.paid_at >= day_bounds_utc(start)[0], Payment.paid_at <= day_bounds_utc(end)[1]
        )
    ).all()

    series: dict[str, dict] = {}
    if group == "day":
        cursor = start
        while cursor <= end:
            series[cursor.isoformat()] = {"period": cursor.isoformat(), "billed": 0.0, "collected": 0.0}
            cursor += timedelta(days=1)
    else:
        cursor = date_type(start.year, start.month, 1)
        while cursor <= end:
            series[cursor.strftime("%Y-%m")] = {"period": cursor.strftime("%Y-%m"), "billed": 0.0, "collected": 0.0}
            month = cursor.month + 1
            year = cursor.year + (1 if month > 12 else 0)
            cursor = date_type(year, 1 if month > 12 else month, 1)

    def key_for(moment: datetime) -> str:
        local = moment + timedelta(minutes=330)
        return local.date().isoformat() if group == "day" else local.strftime("%Y-%m")

    for created_at, total in bills:
        key = key_for(created_at)
        if key in series:
            series[key]["billed"] = round(series[key]["billed"] + as_float(total), 2)
    by_method: dict[str, float] = {}
    for paid_at, amount, method in payments:
        key = key_for(paid_at)
        if key in series:
            series[key]["collected"] = round(series[key]["collected"] + as_float(amount), 2)
        by_method[method] = round(by_method.get(method, 0.0) + as_float(amount), 2)

    billed_total = round(sum(as_float(t) for _, t in bills), 2)
    collected_total = round(sum(as_float(a) for _, a, _ in payments), 2)
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "group": group,
        "series": list(series.values()),
        "totals": {
            "billed": billed_total,
            "collected": collected_total,
            "pending": round(max(0.0, billed_total - collected_total), 2),
        },
        "by_method": by_method,
    }


@router.get("/payments")
def payment_report(
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    rows = db.execute(
        select(Payment.method, func.count(Payment.id), func.sum(Payment.amount))
        .where(Payment.paid_at >= day_bounds_utc(start)[0], Payment.paid_at <= day_bounds_utc(end)[1])
        .group_by(Payment.method)
    ).all()
    status_rows = db.execute(
        select(Bill.payment_status, func.count(Bill.id), func.sum(Bill.total_amount))
        .where(Bill.created_at >= day_bounds_utc(start)[0], Bill.created_at <= day_bounds_utc(end)[1])
        .group_by(Bill.payment_status)
    ).all()
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "by_method": [
            {"method": method, "count": count, "amount": round(as_float(amount), 2)} for method, count, amount in rows
        ],
        "by_status": [
            {"status": status, "count": count, "amount": round(as_float(amount), 2)}
            for status, count, amount in status_rows
        ],
    }


@router.get("/export")
def export_csv(
    report: str = Query(pattern="^(patients|appointments|revenue|doctors)$"),
    from_date: date_type | None = Query(default=None, alias="from"),
    to_date: date_type | None = Query(default=None, alias="to"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    start, end = _range(from_date, to_date)
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    filename = f"medidesk-{report}-{start}-to-{end}.csv"

    if report == "patients":
        writer.writerow(["Patient ID", "Full name", "Age", "Gender", "Mobile", "Email", "Registered on"])
        rows = db.scalars(
            select(Patient).where(
                Patient.created_at >= day_bounds_utc(start)[0], Patient.created_at <= day_bounds_utc(end)[1]
            )
        ).all()
        for patient in rows:
            writer.writerow(
                [
                    patient.patient_code,
                    patient.full_name,
                    patient.age or "",
                    patient.gender,
                    patient.mobile,
                    patient.email or "",
                    patient.created_at.strftime("%d-%m-%Y"),
                ]
            )
    elif report == "appointments":
        writer.writerow(["Date", "Time", "Patient ID", "Patient", "Doctor", "Department", "Visit type", "Status"])
        rows = db.execute(
            select(Appointment, Patient, Doctor)
            .join(Patient, Patient.id == Appointment.patient_id)
            .join(Doctor, Doctor.id == Appointment.doctor_id)
            .where(Appointment.appointment_date >= start, Appointment.appointment_date <= end)
            .order_by(Appointment.appointment_date, Appointment.slot_time)
        ).all()
        for appointment, patient, doctor in rows:
            writer.writerow(
                [
                    appointment.appointment_date.strftime("%d-%m-%Y"),
                    appointment.slot_time,
                    patient.patient_code,
                    patient.full_name,
                    doctor.full_name,
                    appointment.department,
                    appointment.visit_type,
                    appointment.status,
                ]
            )
    elif report == "revenue":
        writer.writerow(["Bill number", "Date", "Patient", "Consultation", "Services", "Discount", "Total", "Status"])
        rows = db.execute(
            select(Bill, Patient)
            .join(Patient, Patient.id == Bill.patient_id)
            .where(Bill.created_at >= day_bounds_utc(start)[0], Bill.created_at <= day_bounds_utc(end)[1])
            .order_by(Bill.created_at)
        ).all()
        for bill, patient in rows:
            writer.writerow(
                [
                    bill.bill_number,
                    bill.created_at.strftime("%d-%m-%Y"),
                    patient.full_name,
                    f"{as_float(bill.consultation_charge):.2f}",
                    f"{as_float(bill.service_charge):.2f}",
                    f"{as_float(bill.discount):.2f}",
                    f"{as_float(bill.total_amount):.2f}",
                    bill.payment_status,
                ]
            )
    else:
        writer.writerow(["Doctor", "Department", "Appointments", "Completed", "Revenue"])
        payload = doctor_report(from_date=start, to_date=end, db=db, user=user)
        for item in payload["items"]:
            writer.writerow(
                [item["doctor_name"], item["department"], item["appointments"], item["completed"], f"{item['revenue']:.2f}"]
            )

    buffer.seek(0)
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
