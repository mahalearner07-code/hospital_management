export type Role = "admin" | "receptionist";

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  last_login_at?: string | null;
}

export interface Patient {
  id: number;
  patient_code: string;
  full_name: string;
  date_of_birth?: string | null;
  age: number;
  gender: string;
  mobile: string;
  email?: string | null;
  address?: string | null;
  emergency_contact?: string | null;
  blood_group?: string | null;
  allergies?: string | null;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  last_visit?: string | null;
  visit_count?: number;
}

export interface PatientList {
  items: Patient[];
  total: number;
  page: number;
  page_size: number;
}

export interface Doctor {
  id: number;
  full_name: string;
  specialization: string;
  department: string;
  qualification?: string | null;
  phone?: string | null;
  email?: string | null;
  consultation_fee: number;
  available_days: string;
  start_time: string;
  end_time: string;
  slot_minutes: number;
  room_number?: string | null;
  is_active: boolean;
  created_at?: string;
}

export interface SlotInfo {
  time: string;
  booked: boolean;
  available: boolean;
}

export interface Availability {
  doctor_id: number;
  date: string;
  working_day: boolean;
  available_days: string;
  slots: SlotInfo[];
}

export interface Appointment {
  id: number;
  patient_id: number;
  doctor_id: number;
  department: string;
  appointment_date: string;
  slot_time: string;
  visit_type: "new" | "follow_up";
  status: "scheduled" | "confirmed" | "completed" | "cancelled" | "no_show";
  reason?: string | null;
  notes?: string | null;
  created_at: string;
  patient_name?: string | null;
  patient_code?: string | null;
  patient_mobile?: string | null;
  doctor_name?: string | null;
  consultation_fee?: number;
  queue_token?: number | null;
  queue_status?: string | null;
}

export interface QueueEntry {
  id: number;
  token_no: number;
  queue_date: string;
  patient_id: number;
  doctor_id?: number | null;
  appointment_id?: number | null;
  status: "waiting" | "called" | "consulting" | "completed" | "cancelled";
  priority: "normal" | "emergency";
  notes?: string | null;
  called_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  patient_name?: string | null;
  patient_code?: string | null;
  patient_mobile?: string | null;
  doctor_name?: string | null;
  waiting_minutes?: number | null;
}

export interface QueueStats {
  date: string;
  waiting: number;
  called: number;
  consulting: number;
  completed: number;
  cancelled: number;
  total: number;
  now_serving_token: number | null;
}

export interface ServiceItem {
  name: string;
  amount: number;
}

export interface Payment {
  id: number;
  bill_id: number;
  amount: number;
  method: string;
  reference?: string | null;
  paid_at: string;
}

export interface Bill {
  id: number;
  bill_number: string;
  patient_id: number;
  appointment_id?: number | null;
  doctor_id?: number | null;
  consultation_charge: number;
  service_charge: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance: number;
  payment_status: "pending" | "partial" | "paid";
  notes?: string | null;
  created_at: string;
  service_items: ServiceItem[];
  payments: Payment[];
  patient_name?: string | null;
  patient_code?: string | null;
  patient_mobile?: string | null;
  doctor_name?: string | null;
}

export interface BillList {
  items: Bill[];
  total: number;
  page: number;
  page_size: number;
}

export interface BillSummary {
  date: string;
  bills_count: number;
  billed_amount: number;
  collected_amount: number;
  pending_amount: number;
  by_method: Record<string, number>;
  paid_bills: number;
  pending_bills: number;
}

export interface DashboardData {
  date: string;
  stats: {
    patients_today: number;
    new_registrations: number;
    appointments_today: number;
    waiting: number;
    consulting: number;
    completed: number;
    revenue_today: number;
    total_patients: number;
    pending_amount: number;
  };
  appointments_today: Appointment[];
  queue: QueueEntry[];
  recent_registrations: Patient[];
  revenue_week: { date: string; label: string; revenue: number }[];
  appointment_status: { status: string; count: number }[];
  doctor_availability: {
    id: number;
    name: string;
    department: string;
    available_days: string;
    hours: string;
    available_today: boolean;
    appointments_today: number;
  }[];
  pending_bills: number;
}

export interface ClinicSettings {
  clinic_name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  logo_text?: string | null;
  currency_symbol: string;
  consultation_fee_default: number;
  slot_minutes: number;
  updated_at?: string | null;
}

export interface AuditEntry {
  id: number;
  username?: string | null;
  action: string;
  entity: string;
  entity_id?: string | null;
  details?: string | null;
  ip_address?: string | null;
  created_at: string;
}

export interface GlobalSearchAppointment {
  id: number;
  patient_name: string;
  patient_code: string;
  appointment_date: string;
  slot_time: string;
  status: string;
  doctor_name?: string | null;
}

export interface GlobalSearchBill {
  id: number;
  bill_number: string;
  patient_name?: string | null;
  total_amount: number;
  payment_status: string;
}

export interface PatientReport {
  from: string;
  to: string;
  total: number;
  daily: { date: string; count: number }[];
}

export interface AppointmentReport {
  from: string;
  to: string;
  total: number;
  daily: { date: string; total: number; completed: number; cancelled: number; scheduled: number }[];
  by_status: { status: string; count: number }[];
  by_department: { department: string; count: number }[];
}

export interface DoctorReport {
  from: string;
  to: string;
  items: {
    doctor_id: number;
    doctor_name: string;
    department: string;
    specialization: string;
    is_active: boolean;
    appointments: number;
    completed: number;
    revenue: number;
  }[];
}

export interface RevenueReport {
  from: string;
  to: string;
  group: "day" | "month";
  series: { period: string; billed: number; collected: number }[];
  totals: { billed: number; collected: number; pending: number };
  by_method: Record<string, number>;
}

export interface PaymentReport {
  from: string;
  to: string;
  by_method: { method: string; count: number; amount: number }[];
  by_status: { status: string; count: number; amount: number }[];
}

export interface GlobalSearchResult {
  query: string;
  patients: {
    id: number;
    patient_code: string;
    full_name: string;
    mobile: string;
    age: number;
    gender: string;
  }[];
  doctors: {
    id: number;
    full_name: string;
    department: string;
    specialization: string;
    is_active: boolean;
  }[];
  appointments: GlobalSearchAppointment[];
  bills: GlobalSearchBill[];
}
