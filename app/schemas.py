"""Pydantic request/response schemas with validation."""

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

GENDERS = ("Male", "Female", "Other")
VISIT_TYPES = ("new", "follow_up")
APPOINTMENT_STATUSES = ("scheduled", "confirmed", "completed", "cancelled", "no_show")
QUEUE_STATUSES = ("waiting", "called", "consulting", "completed", "cancelled")
PAYMENT_METHODS = ("cash", "upi", "card")
PAYMENT_STATUSES = ("pending", "partial", "paid")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth ----------
class LoginRequest(BaseModel):
    username: str = Field(min_length=3, max_length=60)
    password: str = Field(min_length=6, max_length=128)


class UserOut(ORMModel):
    id: int
    username: str
    full_name: str
    role: str
    is_active: bool
    last_login_at: datetime | None = None


class LoginResponse(BaseModel):
    user: UserOut
    expires_in_hours: int


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=6, max_length=128)
    new_password: str = Field(min_length=8, max_length=128)

    @field_validator("new_password")
    @classmethod
    def strong_enough(cls, value: str) -> str:
        if value.isdigit() or value.isalpha():
            raise ValueError("Password must mix letters and numbers")
        return value


# ---------- patients ----------
class PatientBase(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    date_of_birth: date | None = None
    age: int | None = Field(default=None, ge=0, le=120)
    gender: str = Field(default="Other")
    mobile: str
    email: EmailStr | None = None
    address: str | None = Field(default=None, max_length=500)
    emergency_contact: str | None = Field(default=None, max_length=120)
    blood_group: str | None = Field(default=None, max_length=10)
    allergies: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("gender")
    @classmethod
    def valid_gender(cls, value: str) -> str:
        if value not in GENDERS:
            raise ValueError(f"Gender must be one of {', '.join(GENDERS)}")
        return value

    @field_validator("mobile")
    @classmethod
    def valid_mobile(cls, value: str) -> str:
        digits = "".join(ch for ch in value if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) != 10 or digits[0] not in "6789":
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return digits


class PatientCreate(PatientBase):
    pass


class PatientUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    date_of_birth: date | None = None
    age: int | None = Field(default=None, ge=0, le=120)
    gender: str | None = None
    mobile: str | None = None
    email: EmailStr | None = None
    address: str | None = None
    emergency_contact: str | None = None
    blood_group: str | None = None
    allergies: str | None = None
    notes: str | None = None
    is_active: bool | None = None

    @field_validator("gender")
    @classmethod
    def valid_gender(cls, value: str | None) -> str | None:
        if value is not None and value not in GENDERS:
            raise ValueError(f"Gender must be one of {', '.join(GENDERS)}")
        return value

    @field_validator("mobile")
    @classmethod
    def valid_mobile(cls, value: str | None) -> str | None:
        if value is None:
            return None
        digits = "".join(ch for ch in value if ch.isdigit())
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        if len(digits) != 10 or digits[0] not in "6789":
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return digits


class PatientOut(ORMModel):
    id: int
    patient_code: str
    full_name: str
    date_of_birth: date | None
    age: int | None
    gender: str
    mobile: str
    email: str | None
    address: str | None
    emergency_contact: str | None
    blood_group: str | None
    allergies: str | None
    notes: str | None
    is_active: bool
    created_at: datetime


class PatientListResponse(BaseModel):
    items: list[PatientOut]
    total: int
    page: int
    page_size: int


# ---------- doctors ----------
class DoctorBase(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    specialization: str = Field(min_length=2, max_length=120)
    department: str = Field(min_length=2, max_length=80)
    qualification: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    consultation_fee: float = Field(default=500, ge=0, le=1_000_000)
    available_days: str = "Mon,Tue,Wed,Thu,Fri,Sat"
    start_time: str = "09:00"
    end_time: str = "17:00"
    slot_minutes: int = Field(default=20, ge=5, le=120)
    room_number: str | None = None
    is_active: bool = True

    @field_validator("start_time", "end_time")
    @classmethod
    def valid_time(cls, value: str) -> str:
        try:
            hours, minutes = value.split(":")
            if not (0 <= int(hours) <= 23 and 0 <= int(minutes) <= 59):
                raise ValueError
        except (ValueError, AttributeError):
            raise ValueError("Time must use HH:MM (24 hour) format")
        return value


class DoctorCreate(DoctorBase):
    pass


class DoctorUpdate(BaseModel):
    full_name: str | None = None
    specialization: str | None = None
    department: str | None = None
    qualification: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    consultation_fee: float | None = Field(default=None, ge=0, le=1_000_000)
    available_days: str | None = None
    start_time: str | None = None
    end_time: str | None = None
    slot_minutes: int | None = Field(default=None, ge=5, le=120)
    room_number: str | None = None
    is_active: bool | None = None


class DoctorOut(ORMModel):
    id: int
    full_name: str
    specialization: str
    department: str
    qualification: str | None
    phone: str | None
    email: str | None
    consultation_fee: float
    available_days: str
    start_time: str
    end_time: str
    slot_minutes: int
    room_number: str | None
    is_active: bool


# ---------- appointments ----------
class AppointmentCreate(BaseModel):
    patient_id: int
    doctor_id: int
    appointment_date: date
    slot_time: str
    visit_type: Literal["new", "follow_up"] = "new"
    reason: str | None = Field(default=None, max_length=500)
    notes: str | None = Field(default=None, max_length=500)
    add_to_queue: bool = False

    @field_validator("slot_time")
    @classmethod
    def valid_slot(cls, value: str) -> str:
        try:
            hours, minutes = value.split(":")
            if not (0 <= int(hours) <= 23 and 0 <= int(minutes) <= 59):
                raise ValueError
        except (ValueError, AttributeError):
            raise ValueError("Slot time must use HH:MM (24 hour) format")
        return value


class AppointmentUpdate(BaseModel):
    appointment_date: date | None = None
    slot_time: str | None = None
    doctor_id: int | None = None
    visit_type: Literal["new", "follow_up"] | None = None
    status: Literal["scheduled", "confirmed", "completed", "cancelled", "no_show"] | None = None
    reason: str | None = None
    notes: str | None = None


class AppointmentOut(ORMModel):
    id: int
    patient_id: int
    doctor_id: int
    department: str
    appointment_date: date
    slot_time: str
    visit_type: str
    status: str
    reason: str | None
    notes: str | None
    created_at: datetime
    patient_name: str | None = None
    patient_code: str | None = None
    patient_mobile: str | None = None
    doctor_name: str | None = None
    queue_token: int | None = None
    queue_status: str | None = None


# ---------- queue ----------
class QueueCreate(BaseModel):
    patient_id: int
    doctor_id: int | None = None
    appointment_id: int | None = None
    priority: Literal["normal", "emergency"] = "normal"
    notes: str | None = None


class QueueOut(ORMModel):
    id: int
    queue_date: date
    token_no: int
    patient_id: int
    doctor_id: int | None
    appointment_id: int | None
    status: str
    priority: str
    notes: str | None
    created_at: datetime
    called_at: datetime | None
    completed_at: datetime | None
    patient_name: str | None = None
    patient_code: str | None = None
    patient_mobile: str | None = None
    doctor_name: str | None = None


# ---------- billing ----------
class ServiceItem(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    amount: float = Field(ge=0, le=1_000_000)


class BillCreate(BaseModel):
    patient_id: int
    appointment_id: int | None = None
    doctor_id: int | None = None
    consultation_charge: float = Field(default=0, ge=0, le=1_000_000)
    service_items: list[ServiceItem] = Field(default_factory=list)
    discount: float = Field(default=0, ge=0, le=1_000_000)
    notes: str | None = None


class BillUpdate(BaseModel):
    consultation_charge: float | None = Field(default=None, ge=0, le=1_000_000)
    service_items: list[ServiceItem] | None = None
    discount: float | None = Field(default=None, ge=0, le=1_000_000)
    notes: str | None = None


class PaymentCreate(BaseModel):
    amount: float = Field(gt=0, le=1_000_000)
    method: Literal["cash", "upi", "card"] = "cash"
    reference: str | None = Field(default=None, max_length=80)


class PaymentOut(ORMModel):
    id: int
    bill_id: int
    amount: float
    method: str
    reference: str | None
    paid_at: datetime


class BillOut(ORMModel):
    id: int
    bill_number: str
    patient_id: int
    appointment_id: int | None
    doctor_id: int | None
    consultation_charge: float
    service_charge: float
    discount: float
    total_amount: float
    payment_status: str
    notes: str | None
    created_at: datetime
    patient_name: str | None = None
    patient_code: str | None = None
    patient_mobile: str | None = None
    doctor_name: str | None = None
    service_items: list[ServiceItem] = Field(default_factory=list)
    paid_amount: float = 0
    balance: float = 0
    payments: list[PaymentOut] = Field(default_factory=list)


class BillListResponse(BaseModel):
    items: list[BillOut]
    total: int
    page: int
    page_size: int


# ---------- settings ----------
class SettingsOut(ORMModel):
    clinic_name: str
    tagline: str | None
    address: str | None
    phone: str | None
    email: str | None
    gstin: str | None
    logo_text: str | None
    currency_symbol: str
    consultation_fee_default: float
    slot_minutes: int
    updated_at: datetime


class SettingsUpdate(BaseModel):
    clinic_name: str | None = Field(default=None, min_length=2, max_length=120)
    tagline: str | None = Field(default=None, max_length=160)
    address: str | None = None
    phone: str | None = None
    email: EmailStr | None = None
    gstin: str | None = None
    logo_text: str | None = Field(default=None, max_length=4)
    consultation_fee_default: float | None = Field(default=None, ge=0, le=1_000_000)
    slot_minutes: int | None = Field(default=None, ge=5, le=120)


class AuditLogOut(ORMModel):
    id: int
    username: str | None
    action: str
    entity: str
    entity_id: str | None
    details: str | None
    ip_address: str | None
    created_at: datetime
