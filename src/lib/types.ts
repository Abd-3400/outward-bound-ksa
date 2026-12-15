export type Role = "admin" | "warehouse" | "trainer" | "bus_supervisor" | "coordinator";
export type ItemCategory = "individual" | "group" | "consumable";
export type QtyRule = "per_participant" | "per_team" | "per_x_participants" | "fixed";
export type OrderStatus = "issued" | "received" | "returned" | "verified";

export interface Profile { id: string; full_name: string; email: string | null; phone: string | null; role: Role; active: boolean; ops_role_id?: string | null; department_id?: string | null }
export interface Item {
  id: string; name_ar: string; name_en: string | null; category: ItemCategory; rule_type: QtyRule; rule_value: number;
  total_stock: number; low_stock_threshold: number; sort_order: number; active: boolean; out_qty?: number;
}
export interface Activity { id: string; name_ar: string; description: string | null; icon: string | null; active: boolean; sort_order: number; weather_tags?: string[] }
export interface Course {
  id: string; name: string; group_number: string | null; start_date: string; days: number; trainer_id: string | null;
  bus_supervisor_id: string | null; teams_count: number; status: "active" | "completed" | "archived"; created_at: string;
  bus_time?: string | null; meeting_point?: string | null; meeting_map_url?: string | null; emergency_contact?: string | null;
  packing_list?: string | null; camp_rules?: string | null; family_updates?: boolean; journey_enabled?: boolean; coordinator_id?: string | null;
}
export type Rsvp = "pending" | "confirmed" | "declined" | "no_response";
export interface Participant {
  id: string; course_id: string; full_name: string; phone: string | null; email: string | null; team: number; report_token: string;
  guardian_name?: string | null; guardian_phone?: string | null;
  consent_whatsapp?: boolean; consent_calls?: boolean; consent_family?: boolean; opted_out?: boolean; opted_out_at?: string | null;
  rsvp?: Rsvp; rsvp_at?: string | null; decline_reason?: string | null; final_confirmed_at?: string | null;
  needs_human?: boolean; contacted_manually_at?: string | null; feedback_token?: string; created_at?: string;
}
export interface EquipmentOrder {
  id: string; course_id: string; status: OrderStatus; issued_by: string | null; issued_at: string | null; issue_signature: string | null;
  received_by: string | null; received_at: string | null; receive_signature: string | null; returned_by: string | null; returned_at: string | null;
  return_signature: string | null; verified_by: string | null; verified_at: string | null; notes: string | null;
}
export interface OrderLine {
  id: string; order_id: string; item_id: string; qty_issued: number; qty_received: number | null; receive_note: string | null;
  qty_returned: number | null; qty_lost: number; qty_damaged: number; return_note: string | null; photo_url: string | null;
  qty_verified: number | null; verify_note: string | null;
}
export type CriterionKey = "teamwork" | "leadership" | "communication" | "responsibility" | "resilience";
export interface DailyEvaluation extends Record<CriterionKey, number> {
  participant_id: string; course_id: string; day: number; note: string | null; updated_at?: string;
}
export interface FirstImpression { participant_id: string; course_id: string; rating: number; note: string | null }
export interface TeamDay { course_id: string; team: number; day: number; activity_ids: string[]; completed: boolean; completed_at: string | null }
export interface Report {
  participant_id: string; course_id: string; strengths: string | null; improvements: string | null; advice: string | null;
  trainer_message: string | null; status: "draft" | "approved"; ai_generated_at: string | null; approved_at: string | null; sent_at: string | null;
}

// ------------------------------------------------------------------ Participant journey
export interface BusAttendance { participant_id: string; course_id: string; status: "present" | "absent"; marked_at: string }
export type MsgChannel = "whatsapp" | "call" | "email" | "note" | "system";
export interface JourneyMessage {
  id: string; course_id: string; participant_id: string | null; direction: "out" | "in" | "internal"; channel: MsgChannel; kind: string;
  recipient: string | null; body: string | null; buttons: { id: string; title: string }[] | null; payload: Record<string, unknown> | null;
  status: string; provider_id: string | null; error: string | null; dedupe_key: string | null;
  ai: { confident?: boolean; sensitive?: boolean; category?: string; summary?: string; escalated?: boolean } | null;
  sent_by: string | null; created_at: string;
}
export interface JourneyCall {
  id: string; course_id: string; participant_id: string; reason: string; ask_key: string | null; attempt: number;
  status: "scheduled" | "in_progress" | "completed" | "no_answer" | "failed" | "cancelled"; outcome: string | null;
  summary: string | null; transcript: string | null; simulated: boolean; provider: string | null; scheduled_for: string;
  started_at: string | null; ended_at: string | null; created_at: string;
}
export interface StaffTask {
  id: string; course_id: string | null; participant_id: string | null; kind: string; title: string; details: string | null;
  assignee_id: string | null; due_at: string | null; status: "open" | "in_progress" | "done"; created_at: string; done_at: string | null;
}
export interface AppNotification { id: string; user_id: string; kind: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string }
export interface FeedbackResponse { participant_id: string; course_id: string; q1: number; q2: number; q3: number; q4: number; q5: number; comment: string | null; created_at: string }
export interface CourseFaq { id: string; course_id: string | null; category: string; question: string; answer: string; sort_order: number }
export interface JourneySettings {
  id: number; simulation_mode: boolean; voice_calls_enabled: boolean; email_enabled: boolean; whatsapp_number: string | null;
  reminder1_days: number; reminder2_days: number; send_hour: number; fallback_hours: number; max_call_attempts: number; call_retry_hours: number;
  quiet_start: number; quiet_end: number; family_update_hour: number; feedback_days_after: number; daily_summary_hour: number;
  templates: Record<string, string>; wa_templates: Record<string, string>; sim_clock_offset_minutes: number; last_daily_summary: string | null;
}
