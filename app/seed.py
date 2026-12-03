"""First-boot bootstrap: users, clinic settings and fictional sample data.

No real patient data is used - all names, numbers and records below are invented.
"""

import random
from datetime import date, datetime, time, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .config import (
    SEED_ADMIN_PASSWORD,
    SEED_ADMIN_USERNAME,
    SEED_RECEPTION_PASSWORD,
    SEED_RECEPTION_USERNAME,
    SEED_SAMPLE_DATA,
)
from .models import Appointment, Bill, ClinicSettings, Doctor, Patient, Payment, QueueEntry, User
from .security import generate_secret, hash_password

DOCTOR_SEEDS = [
    ("Dr. Ananya Iyer", "General Medicine", "General Medicine", "MBBS, MD", 500, "Mon,Tue,Wed,Thu,Fri,Sat", "09:00", "14:00", "101"),
    ("Dr. Rohan Deshmukh", "Cardiology", "Cardiology", "MBBS, DM (Cardio)", 900, "Mon,Wed,Fri", "10:00", "16:00", "203"),
    ("Dr. Priya Nair", "Paediatrics", "Paediatrics", "MBBS, DCH", 600, "Tue,Thu,Sat", "09:30", "15:30", "105"),
    ("Dr. Vikram Sethi", "Orthopaedics", "Orthopaedics", "MBBS, MS (Ortho)", 800, "Mon,Tue,Thu,Fri", "11:00", "17:00", "207"),
    ("Dr. Meera Krishnan", "Dermatology", "Dermatology", "MBBS, MD (Derm)", 700, "Wed,Thu,Sat", "10:00", "16:00", "109"),
    ("Dr. Arjun Patel", "ENT", "ENT", "MBBS, MS (ENT)", 550, "Mon,Wed,Fri,Sat", "09:00", "13:00", "111"),
]

PATIENT_SEEDS = [
    ("Ramesh Kumar", "Male", "1985-04-12", "9812345670", "ramesh.kumar@example.com", "B-14, Lajpat Nagar, New Delhi", "Sunita Kumar - 9812345671", "B+"),
    ("Sunita Sharma", "Female", "1990-11-23", "9823456781", "sunita.sharma@example.com", "22, MG Road, Pune", "Mahesh Sharma - 9823456782", "O+"),
    ("Aarav Menon", "Male", "2016-06-08", "9834567892", "menon.family@example.com", "7, Indiranagar, Bengaluru", "Divya Menon - 9834567893", "A+"),
    ("Lakshmi Venkatesh", "Female", "1962-02-17", "9845678903", None, "45, T Nagar, Chennai", "Ravi Venkatesh - 9845678904", "AB+"),
    ("Imran Qureshi", "Male", "1978-09-30", "9856789014", "imran.q@example.com", "9/3, Banjara Hills, Hyderabad", "Ayesha Qureshi - 9856789015", "B-"),
    ("Kavita Joshi", "Female", "1994-03-05", "9867890125", "kavita.joshi@example.com", "18, Koregaon Park, Pune", "Nitin Joshi - 9867890126", "O-"),
    ("Sanjay Bhatt", "Male", "1970-12-01", "9878901236", None, "301, Salt Lake, Kolkata", "Rekha Bhatt - 9878901237", "A-"),
    ("Ananya Das", "Female", "1998-07-19", "9889012347", "ananya.das@example.com", "12B, Gariahat, Kolkata", "Sujata Das - 9889012348", "B+"),
    ("Rahul Verma", "Male", "1988-01-25", "9890123458", "rahul.verma@example.com", "56, Sector 22, Noida", "Pooja Verma - 9890123459", "O+"),
    ("Fatima Sheikh", "Female", "2001-05-14", "9901234569", "fatima.sheikh@example.com", "4, Colaba, Mumbai", "Yusuf Sheikh - 9901234570", "AB-"),
    ("Deepak Reddy", "Male", "1955-08-21", "9912345670", None, "78, Jubilee Hills, Hyderabad", "Anita Reddy - 9912345671", "B+"),
    ("Sneha Pillai", "Female", "1992-10-09", "9923456781", "sneha.pillai@example.com", "23, Vyttila, Kochi", "Gopal Pillai - 9923456782", "A+"),
    ("Manish Gupta", "Male", "1983-06-27", "9934567892", "manish.gupta@example.com", "89, Civil Lines, Jaipur", "Neha Gupta - 9934567893", "O+"),
    ("Ishita Bose", "Female", "2010-02-11", "9945678903", None, "5, Ballygunge, Kolkata", "Amit Bose - 9945678904", "B+"),
    ("Ganesh Kulkarni", "Male", "1968-04-02", "9956789014", "ganesh.k@example.com", "17, Deccan Gymkhana, Pune", "Usha Kulkarni - 9956789015", "A-"),
    ("Zoya Khan", "Female", "1996-12-30", "9967890125", "zoya.khan@example.com", "61, Hazratganj, Lucknow", "Nadeem Khan - 9967890126", "O+"),
    ("Suresh Naidu", "Male", "1974-03-18", "9978901236", None, "3, Anna Nagar, Chennai", "Latha Naidu - 9978901237", "B-"),
    ("Pooja Mehta", "Female", "1987-09-07", "9989012347", "pooja.mehta@example.com", "34, Vastrapur, Ahmedabad", "Kunal Mehta - 9989012348", "A+"),
]

REASONS = [
    "Fever and body ache for 3 days",
    "Routine diabetes follow-up",
    "Chest discomfort on exertion",
    "Child immunisation review",
    "Knee pain after fall",
    "Persistent skin rash",
    "Ear pain with reduced hearing",
    "Annual health check-up",
    "Blood pressure review",
    "Migraine consultation",
]

SLOTS = [
    "09:00", "09:20", "09:40", "10:00", "10:20", "10:40", "11:00", "11:20",
    "11:40", "12:00", "12:20", "14:00", "14:20", "14:40", "15:00", "15:20",
]

SERVICES = [
    ("Complete Blood Count", 350),
    ("ECG", 400),
    ("Dressing", 250),
    ("X-Ray (Chest)", 600),
    ("Injection / IV", 300),
    ("Dengue Rapid Test", 700),
]


def _seed_users(db: Session) -> None:
    existing = db.scalar(select(func.count(User.id))) or 0
    if existing:
        return
    db.add_all(
        [
            User(
                username=SEED_ADMIN_USERNAME,
                full_name="Dr. Nisha Rao (Administrator)",
                password_hash=hash_password(SEED_ADMIN_PASSWORD),
                role="admin",
            ),
            User(
                username=SEED_RECEPTION_USERNAME,
                full_name="Ritu Sharma",
                password_hash=hash_password(SEED_RECEPTION_PASSWORD),
                role="receptionist",
            ),
        ]
    )
    db.commit()


def _seed_settings(db: Session) -> None:
    if db.scalars(select(ClinicSettings).limit(1)).first():
        return
    db.add(
        ClinicSettings(
            clinic_name="MediDesk Clinic",
            tagline="Smart clinic reception, simplified",
            address="2nd Floor, Sunrise Medical Plaza, 24 MG Road, Bengaluru 560001",
            phone="+91 80 4123 8890",
            email="frontdesk@medideskclinic.in",
            gstin="29ABCDE1234F1Z5",
            logo_text="MD",
            currency_symbol="\u20b9",
            consultation_fee_default=500,
            slot_minutes=20,
            session_secret=generate_secret(),
        )
    )
    db.commit()


def _seed_sample(db: Session) -> None:
    if (db.scalar(select(func.count(Doctor.id))) or 0) > 0:
        return
    rng = random.Random(20260214)

    doctors = []
    for name, spec, dept, qual, fee, days, start, end, room in DOCTOR_SEEDS:
        doctors.append(
            Doctor(
                full_name=name,
                specialization=spec,
                department=dept,
                qualification=qual,
                phone=f"9{rng.randint(100000000, 999999999)}",
                email=f"{name.split()[1].lower()}.{name.split()[-1].lower()}@medideskclinic.in",
                consultation_fee=fee,
                available_days=days,
                start_time=start,
                end_time=end,
                slot_minutes=20,
                room_number=room,
                is_active=True,
            )
        )
    db.add_all(doctors)
    db.commit()

    patients = []
    for index, (name, gender, dob, mobile, email, address, emergency, blood) in enumerate(PATIENT_SEEDS, start=1):
        born = date.fromisoformat(dob)
        age = max(0, (date.today() - born).days // 365)
        patients.append(
            Patient(
                patient_code=f"MD-{date.today().year}-{index:04d}",
                full_name=name,
                date_of_birth=born,
                age=age,
                gender=gender,
                mobile=mobile,
                email=email,
                address=address,
                emergency_contact=emergency,
                blood_group=blood,
                allergies="Penicillin" if index % 7 == 0 else None,
                created_at=datetime.now(timezone.utc) - timedelta(days=rng.randint(0, 40), hours=rng.randint(0, 8)),
            )
        )
    db.add_all(patients)
    db.commit()

    today = date.today()
    appointments: list[Appointment] = []
    for offset in range(-13, 4):
        day = today + timedelta(days=offset)
        if day.weekday() == 6:
            continue
        for _ in range(rng.randint(3, 8)):
            doctor = rng.choice(doctors)
            slot = rng.choice(SLOTS)
            patient = rng.choice(patients)
            if any(
                a.doctor_id == doctor.id and a.appointment_date == day and a.slot_time == slot for a in appointments
            ):
                continue
            if offset < 0:
                status = rng.choice(["completed", "completed", "completed", "cancelled", "no_show"])
            elif offset == 0:
                status = rng.choice(["completed", "completed", "confirmed", "confirmed", "scheduled"])
            else:
                status = rng.choice(["scheduled", "confirmed"])
            appointments.append(
                Appointment(
                    patient_id=patient.id,
                    doctor_id=doctor.id,
                    department=doctor.department,
                    appointment_date=day,
                    slot_time=slot,
                    visit_type=rng.choice(["new", "new", "follow_up"]),
                    status=status,
                    reason=rng.choice(REASONS),
                    created_at=datetime.now(timezone.utc) - timedelta(days=max(1, -offset) + 1),
                )
            )
    db.add_all(appointments)
    db.commit()

    bills: list[Bill] = []
    for appointment in appointments:
        if appointment.status != "completed":
            continue
        doctor = next(d for d in doctors if d.id == appointment.doctor_id)
        items = rng.sample(SERVICES, rng.randint(0, 2))
        service_total = sum(amount for _, amount in items)
        consultation = float(doctor.consultation_fee)
        discount = float(rng.choice([0, 0, 0, 50, 100]))
        total = max(0.0, consultation + service_total - discount)
        created = datetime.combine(appointment.appointment_date, time(12, 30), tzinfo=timezone.utc)
        paid = rng.random() > 0.18
        bill = Bill(
            bill_number=f"INV-{appointment.appointment_date.strftime('%Y%m%d')}-{len(bills) + 1:04d}",
            patient_id=appointment.patient_id,
            appointment_id=appointment.id,
            doctor_id=appointment.doctor_id,
            consultation_charge=consultation,
            service_charge=service_total,
            discount=discount,
            total_amount=total,
            payment_status="paid" if paid else "pending",
            service_items=__import__("json").dumps([{"name": n, "amount": a} for n, a in items]),
            created_at=created,
        )
        bills.append(bill)
        db.add(bill)
    db.commit()

    for bill in bills:
        if bill.payment_status == "paid":
            db.add(
                Payment(
                    bill_id=bill.id,
                    amount=bill.total_amount,
                    method=rng.choice(["cash", "upi", "upi", "card"]),
                    reference=f"REF{rng.randint(100000, 999999)}" if rng.random() > 0.5 else None,
                    paid_at=bill.created_at + timedelta(minutes=rng.randint(5, 40)),
                )
            )
    db.commit()

    # Today's live queue with a mix of statuses.
    today_appointments = [a for a in appointments if a.appointment_date == today and a.status != "cancelled"]
    token = 0
    now = datetime.now(timezone.utc)
    statuses = ["completed", "consulting", "called", "waiting", "waiting", "waiting"]
    for index, appointment in enumerate(today_appointments[:6]):
        token += 1
        status = statuses[index % len(statuses)]
        db.add(
            QueueEntry(
                queue_date=today,
                token_no=token,
                patient_id=appointment.patient_id,
                doctor_id=appointment.doctor_id,
                appointment_id=appointment.id,
                status=status,
                priority="emergency" if index == 3 else "normal",
                created_at=now - timedelta(minutes=(6 - index) * 12),
                called_at=now - timedelta(minutes=(6 - index) * 8) if status != "waiting" else None,
                completed_at=now - timedelta(minutes=10) if status == "completed" else None,
            )
        )
    db.commit()


def init_db(db: Session) -> None:
    _seed_settings(db)
    _seed_users(db)
    if SEED_SAMPLE_DATA:
        _seed_sample(db)
