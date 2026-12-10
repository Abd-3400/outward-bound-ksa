export type Role = "admin" | "warehouse" | "trainer" | "bus_supervisor";
export type ItemCategory = "individual" | "group" | "consumable";
export type QtyRule = "per_participant" | "per_team" | "per_x_participants" | "fixed";
export type OrderStatus = "issued" | "received" | "returned" | "verified";

export interface Profile { id: string; full_name: string; email: string | null; phone: string | null; role: Role; active: boolean }
export interface Item {
  id: string; name_ar: string; name_en: string | null; category: ItemCategory; rule_type: QtyRule; rule_value: number;
  total_stock: number; low_stock_threshold: number; sort_order: number; active: boolean; out_qty?: number;
}
export interface Activity { id: string; name_ar: string; description: string | null; icon: string | null; active: boolean; sort_order: number }
export interface Course {
  id: string; name: string; group_number: string | null; start_date: string; days: number; trainer_id: string | null;
  bus_supervisor_id: string | null; teams_count: number; status: "active" | "completed" | "archived"; created_at: string;
}
export interface Participant { id: string; course_id: string; full_name: string; phone: string | null; email: string | null; team: number; report_token: string }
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
