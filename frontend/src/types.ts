export type Role = "admin" | "receptionist";

export interface User {
  id: number;
  username: string;
  full_name: string;
  role: Role;
  email?: string | null;
  phone?: string | null;
  is_active: boolean;
  last_login_at?: string | null;
  created_at?: string;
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
  notes?: string | null;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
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
  room_no?: string | null;
  is_active: boolean;
  created_at?: string;
  appointments_today?: number;
  patients_total?: number;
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
  priority: "normal" | "urgent" | "emergency";
  reason?: string | null;
  called_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  patient_name?: string | null;
  patient_code?: string | null;
  patient_mobile?: string | null;
  doctor_name?: string | null;
  waiting_minutes?: number;
}

export interface QueueStats {
  waiting: number;
  called: number;
  consulting: number;
  completed: number;
  cancelled: number;
  total: number;
  now_serving_token: number | null;
  next_token: number;
}

export interface ServiceItem {
  name: string;
  amount: number;
}

export interface Payment {
  id: number;
  bill_id: number;
  amount: number;
  method: "Cash" | "UPI" | "Card";
  reference?: string | null;
  paid_at: string;
  received_by?: string | null;
}

export interface Bill {
  id: number;
  bill_number: string;
  patient_id: number;
  appointment_id?: number | null;
  doctor_id?: number | null;
  consultation_fee: number;
  service_items: ServiceItem[];
  service_total: number;
  subtotal: number;
  discount: number;
  total_amount: number;
  paid_amount: number;
  balance: number;
  payment_status: "pending" | "partial" | "paid";
  notes?: string | null;
  created_at: string;
  patient_name?: string | null;
  patient_code?: string | null;
  patient_mobile?: string | null;
  doctor_name?: string | null;
  payments: Payment[];
}

export interface BillList {
  items: Bill[];
  total: number;
  page: number;
  page_size: number;
}

export interface BillSummary {
  bills_count: number;
  billed_amount: number;
  collected_amount: number;
  pending_amount: number;
  paid_bills: number;
  pending_bills: number;
  by_method: Record<string, number>;
  date: string;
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
  website?: string | null;
  logo_url?: string | null;
  registration_no?: string | null;
  gstin?: string | null;
  currency: string;
  consultation_fee_default: number;
  token_prefix: string;
  working_hours?: string | null;
}

export interface AuditEntry {
  id: number;
  user_id?: number | null;
  username?: string | null;
  action: string;
  entity: string;
  entity_id?: number | null;
  description?: string | null;
  ip_address?: string | null;
  created_at: string;
}

export interface GlobalSearchResult {
  patients: {
    id: number;
    patient_code: string;
    full_name: string;
    mobile: string;
    age: number;
    gender: string;
  }[];
  appointments: Appointment[];
  bills: Bill[];
  doctors: { id: number; full_name: string; specialization: string; department: string }[];
}
