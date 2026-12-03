"""Dashboard aggregates - every figure comes from the database."""

from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Appointment, Bill, Doctor, Patient, Payment, QueueEntry, User
from ..utils import as_float, day_bounds_utc, today_local

router = APIRouter(prefix="/api/dashboard", tags=["dashboard"])


@router.get("")
def dashboard(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    today = today_local()
    start, end = day_bounds_utc(today)
    week_start = today - timedelta(days=6)

    patients_today = db.scalar(
        select(func.count(Patient.id)).where(Patient.created_at >= start, Patient.created_at <= end)
    ) or 0
    total_patients = db.scalar(select(func.count(Patient.id)).where(Patient.is_active.is_(True))) or 0
    appointments_today = db.scalar(
        select(func.count(Appointment.id)).where(Appointment.appointment_date == today)
    ) or 0
    completed_today = db.scalar(
        select(func.count(Appointment.id)).where(
            Appointment.appointment_date == today, Appointment.status == "completed"
        )
    ) or 0
    waiting = db.scalar(
        select(func.count(QueueEntry.id)).where(QueueEntry.queue_date == today, QueueEntry.status == "waiting")
    ) or 0
    consulting = db.scalar(
        select(func.count(QueueEntry.id)).where(QueueEntry.queue_date == today, QueueEntry.status == "consulting")
    ) or 0
    queue_completed = db.scalar(
        select(func.count(QueueEntry.id)).where(QueueEntry.queue_date == today, QueueEntry.status == "completed")
    ) or 0

    payments_today = db.scalars(
        select(Payment).where(Payment.paid_at >= start, Payment.paid_at <= end)
    ).all()
    revenue_today = round(sum(as_float(p.amount) for p in payments_today), 2)

    pending_amount = db.scalar(
        select(func.sum(Bill.total_amount - func.coalesce(
            select(func.sum(Payment.amount)).where(Payment.bill_id == Bill.id).scalar_subquery(), 0
        ))).where(Bill.payment_status != "paid")
    )

    todays_appointments = db.execute(
        select(Appointment, Patient, Doctor)
        .join(Patient, Patient.id == Appointment.patient_id, isouter=True)
        .join(Doctor, Doctor.id == Appointment.doctor_id, isouter=True)
        .where(Appointment.appointment_date == today)
        .order_by(Appointment.slot_time)
        .limit(8)
    ).all()

    queue_rows = db.execute(
        select(QueueEntry, Patient, Doctor)
        .join(Patient, Patient.id == QueueEntry.patient_id, isouter=True)
        .join(Doctor, Doctor.id == QueueEntry.doctor_id, isouter=True)
        .where(QueueEntry.queue_date == today, QueueEntry.status.in_(("waiting", "called", "consulting")))
        .order_by(QueueEntry.token_no)
        .limit(10)
    ).all()

    recent_patients = db.scalars(select(Patient).order_by(Patient.created_at.desc()).limit(6)).all()

    appointment_status = [
        {"status": status, "count": count}
        for status, count in db.execute(
            select(Appointment.status, func.count(Appointment.id))
            .where(Appointment.appointment_date == today)
            .group_by(Appointment.status)
        ).all()
    ]

    token_by_appointment = {
        appt_id: token
        for appt_id, token in db.execute(
            select(QueueEntry.appointment_id, QueueEntry.token_no).where(
                QueueEntry.queue_date == today, QueueEntry.appointment_id.isnot(None)
            )
        ).all()
    }

    pending_bills = db.scalar(select(func.count(Bill.id)).where(Bill.payment_status != "paid")) or 0

    def minutes_waiting(moment):
        if moment is None:
            return None
        reference = datetime.now(moment.tzinfo) if moment.tzinfo else datetime.utcnow()
        return max(0, int((reference - moment).total_seconds() // 60))

    # 7 day revenue + appointment trend
    revenue_series = []
    appointment_series = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        day_start, day_end = day_bounds_utc(day)
        day_payments = db.scalars(
            select(Payment).where(Payment.paid_at >= day_start, Payment.paid_at <= day_end)
        ).all()
        day_appointments = db.execute(
            select(Appointment.status).where(Appointment.appointment_date == day)
        ).all()
        revenue_series.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%a"),
                "revenue": round(sum(as_float(p.amount) for p in day_payments), 2),
            }
        )
        appointment_series.append(
            {
                "date": day.isoformat(),
                "label": day.strftime("%a"),
                "total": len(day_appointments),
                "completed": sum(1 for (s,) in day_appointments if s == "completed"),
                "cancelled": sum(1 for (s,) in day_appointments if s in ("cancelled", "no_show")),
            }
        )

    doctors = db.scalars(select(Doctor).order_by(Doctor.full_name)).all()
    doctor_cards = []
    for doctor in doctors:
        today_count = db.scalar(
            select(func.count(Appointment.id)).where(
                Appointment.doctor_id == doctor.id, Appointment.appointment_date == today
            )
        ) or 0
        doctor_cards.append(
            {
                "id": doctor.id,
                "full_name": doctor.full_name,
                "specialization": doctor.specialization,
                "department": doctor.department,
                "available_days": doctor.available_days,
                "start_time": doctor.start_time,
                "end_time": doctor.end_time,
                "is_active": doctor.is_active,
                "today_appointments": today_count,
                "on_duty": doctor.is_active and today.strftime("%a") in doctor.available_days.split(","),
            }
        )

    new_registrations = patients_today
    return {
        "date": today.isoformat(),
        "stats": {
            "patients_today": patients_today,
            "new_registrations": new_registrations,
            "appointments_today": appointments_today,
            "waiting": waiting,
            "consulting": consulting,
            "completed": completed_today,
            "queue_completed": queue_completed,
            "revenue_today": revenue_today,
            "total_patients": total_patients,
            "pending_amount": round(as_float(pending_amount), 2),
            "payments_count": len(payments_today),
        },
        "appointments_today": [
            {
                "id": a.id,
                "patient_id": a.patient_id,
                "doctor_id": a.doctor_id,
                "department": a.department,
                "appointment_date": a.appointment_date.isoformat(),
                "slot_time": a.slot_time,
                "visit_type": a.visit_type,
                "status": a.status,
                "reason": a.reason,
                "notes": a.notes,
                "created_at": a.created_at.isoformat(),
                "patient_name": p.full_name if p else None,
                "patient_code": p.patient_code if p else None,
                "patient_mobile": p.mobile if p else None,
                "doctor_name": d.full_name if d else None,
                "consultation_fee": as_float(d.consultation_fee) if d else None,
                "queue_token": token_by_appointment.get(a.id),
                "queue_status": None,
            }
            for a, p, d in todays_appointments
        ],
        "queue": [
            {
                "id": q.id,
                "token_no": q.token_no,
                "queue_date": q.queue_date.isoformat(),
                "patient_id": q.patient_id,
                "doctor_id": q.doctor_id,
                "appointment_id": q.appointment_id,
                "status": q.status,
                "priority": q.priority,
                "notes": q.notes,
                "called_at": q.called_at.isoformat() if q.called_at else None,
                "completed_at": q.completed_at.isoformat() if q.completed_at else None,
                "created_at": q.created_at.isoformat(),
                "patient_name": p.full_name if p else None,
                "patient_code": p.patient_code if p else None,
                "patient_mobile": p.mobile if p else None,
                "doctor_name": d.full_name if d else None,
                "waiting_minutes": minutes_waiting(q.created_at),
            }
            for q, p, d in queue_rows
        ],
        "recent_registrations": [
            {
                "id": p.id,
                "patient_code": p.patient_code,
                "full_name": p.full_name,
                "date_of_birth": p.date_of_birth.isoformat() if p.date_of_birth else None,
                "gender": p.gender,
                "age": p.age,
                "mobile": p.mobile,
                "email": p.email,
                "address": p.address,
                "emergency_contact": p.emergency_contact,
                "blood_group": p.blood_group,
                "allergies": p.allergies,
                "notes": p.notes,
                "is_active": p.is_active,
                "created_at": p.created_at.isoformat(),
                "last_visit": p.last_visit.isoformat() if getattr(p, "last_visit", None) else None,
            }
            for p in recent_patients
        ],
        "revenue_week": revenue_series,
        "appointment_status": appointment_status,
        "doctor_availability": [
            {
                "id": doctor["id"],
                "name": doctor["full_name"],
                "department": doctor["department"],
                "available_days": doctor["available_days"],
                "hours": f"{doctor['start_time']} – {doctor['end_time']}",
                "available_today": doctor["on_duty"],
                "appointments_today": doctor["today_appointments"],
            }
            for doctor in doctor_cards
        ],
        "pending_bills": pending_bills,
    }
