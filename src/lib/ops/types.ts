/** Types for the operations management module (mirror supabase/migrations/0004_ops_foundation.sql). */
export type Priority = "critical" | "high" | "medium" | "low";
export type TaskStatus = "not_started" | "planned" | "in_progress" | "waiting" | "blocked" | "completed" | "cancelled";
export type ProjectStatus = "lead" | "received" | "planning" | "active" | "on_hold" | "closing" | "completed" | "cancelled";
export type ProgramStatus = "planning" | "active" | "on_hold" | "completed" | "cancelled";
export type CourseLifecycle = "draft" | "planning" | "preparation" | "readiness_review" | "ready" | "go" | "no_go" | "in_progress" | "completed" | "closed" | "cancelled";
export type Workstream = "delivery" | "internal_development" | "internal_task";
export type RaciType = "accountable" | "responsible" | "consulted" | "informed";

interface Stamp { created_at: string; updated_at?: string; created_by?: string | null; updated_by?: string | null }

export interface Organization extends Stamp { id: string; name: string; legal_name: string | null; logo_url: string | null; timezone: string; default_currency: string; default_locale: string; settings_json: Record<string, unknown> }
export interface Department extends Stamp { id: string; code: string; name_ar: string; name_en: string; manager_role_id: string | null; sort_order: number; is_active: boolean; parent_id: string | null; kind: "office" | "directorate" | "section" }
export interface JobTitle extends Stamp { id: string; department_id: string; name_ar: string; name_en: string; description: string | null; is_manager: boolean; is_active: boolean }
export interface OpsRole extends Stamp { id: string; key: string; name_ar: string; name_en: string; description: string | null; is_system: boolean }
export interface Permission { key: string; module: string; action: string; description: string; sort_order: number }
export interface OpsProfile { id: string; full_name: string; email: string | null; phone: string | null; role: string; active: boolean; department_id: string | null; job_title_id: string | null; ops_role_id: string | null; manager_id: string | null; last_login_at: string | null }

export interface Client extends Stamp { id: string; client_code: string; name: string; contact_person: string | null; email: string | null; phone: string | null; address: string | null; notes: string | null; status: "active" | "inactive" }
export interface Site extends Stamp { id: string; site_code: string; name: string; type: string; address: string | null; capacity: number | null; status: string }

export interface Project extends Stamp {
  id: string; project_code: string; client_id: string | null; project_name: string; description: string | null; scope: string | null; contract_reference: string | null;
  start_date: string | null; end_date: string | null; project_manager_role_id: string | null; project_manager_user_id: string | null;
  budget_amount: number | null; contract_value?: number | null; currency: string; status: ProjectStatus; priority: Priority; progress_method: "weighted_tasks" | "manual";
  overall_progress: number; risk_level: "low" | "medium" | "high" | "critical"; notes: string | null;
  /** The operating request (what the upper level asks the operations team to deliver). */
  requesting_entity: string | null; program_type: string | null; planned_participants: number | null; planned_cohorts: number | null; preferred_city: string | null;
}
export interface ProjectV extends Project { client_name: string | null; project_manager_role_name: string | null; project_manager_name: string | null; progress: number; programs_count: number; courses_count: number; open_tasks: number; overdue_tasks: number }
export interface Program extends Stamp {
  id: string; program_code: string; project_id: string; name: string; description: string | null; objectives: string | null; learning_outcomes: string | null;
  target_group: string | null; planned_participants: number | null; start_date: string | null; end_date: string | null; status: ProgramStatus;
  program_owner_role_id: string | null; program_owner_user_id: string | null; weight: number;
}
export interface OpsCourse {
  id: string; course_code: string; name: string; project_id: string | null; program_id: string | null; cohort_name: string | null; course_type: string | null;
  start_date: string; days: number; location_id: string | null; planned_participants: number | null; course_coordinator_role_id: string | null;
  coordinator_id: string | null; trainer_id: string | null; lifecycle_status: CourseLifecycle; readiness_percentage: number; go_no_go_decision: string;
  notes: string | null; weight: number; status: string; teams_count: number; group_number: string | null;
}
export interface TaskTemplate extends Stamp {
  id: string; template_set: string; template_name: string; applies_to: "project" | "program" | "course" | "development"; phase: string;
  department_id: string; job_title_id: string | null; default_title: string; description: string | null; default_priority: Priority;
  relative_due_days: number | null; relative_to: "start" | "end"; default_weight: number; is_mandatory: boolean; is_safety_critical: boolean;
  sort_order: number; checklist_json: string[]; version: number; active: boolean;
}
export interface Task extends Stamp {
  id: string; task_code: string; title: string; description: string | null; workstream: Workstream;
  project_id: string | null; program_id: string | null; course_id: string | null; development_initiative_id: string | null; parent_task_id: string | null;
  template_id: string | null; template_version: number | null; phase: string | null;
  department_id: string | null; responsible_role_id: string | null; assignee_user_id: string | null; reviewer_role_id: string | null;
  status: TaskStatus; priority: Priority; progress_percent: number; weight: number; is_safety_critical: boolean;
  start_date: string | null; due_date: string | null; completed_at: string | null; last_update: string; next_action: string | null; blocker_description: string | null;
  status_reason: string | null; requires_approval: boolean; approval_status: "not_required" | "pending" | "approved" | "rejected"; sort_order: number;
}
export interface TaskV extends Task {
  is_overdue: boolean; project_code: string | null; project_name: string | null; program_code: string | null; program_name: string | null;
  course_code: string | null; course_name: string | null; department_name: string | null; responsible_role_name: string | null; assignee_name: string | null;
}
export interface ChecklistItem { id: string; task_id: string; title: string; is_completed: boolean; completed_by: string | null; completed_at: string | null; sort_order: number }
export interface TaskComment { id: string; task_id: string; user_id: string; comment: string; created_at: string }
export interface TaskHistory { id: number; task_id: string; field: string; old_value: string | null; new_value: string | null; reason: string | null; changed_by: string | null; changed_at: string }
export interface TaskDependency { id: string; predecessor_task_id: string; successor_task_id: string; dependency_type: string }
export interface TaskAssignment { id: string; task_id: string; department_id: string | null; responsible_role_id: string | null; assigned_user_id: string | null; assignment_type: RaciType; due_date: string | null; status: string }
export interface Milestone { id: string; project_id: string; title: string; description: string | null; due_date: string | null; completed_at: string | null; status: string; owner_role_id: string | null; owner_user_id: string | null }
export interface Deliverable { id: string; project_id: string; title: string; description: string | null; acceptance_criteria: string | null; due_date: string | null; status: string; approved_at: string | null }
export interface Requirement { id: string; project_id: string; requirement: string; category: string; priority: Priority; owner_role_id: string | null; due_date: string | null; status: string }
export interface AuditRow { id: number; entity: string; entity_id: string | null; action: string; user_id: string | null; details: { old?: Record<string, unknown> | null; new?: Record<string, unknown> | null } | null; created_at: string }

// ------------------------------------------------------------------ phase 3: readiness, GO/NO-GO, instructors, participants
export type ReadinessStatus = "not_ready" | "partial" | "ready" | "not_applicable";
export interface ReadinessCategory { id: string; code: string; name_ar: string; name_en: string; default_department_id: string | null; sort_order: number; is_active: boolean }
export interface ReadinessTemplate { id: string; template_set: string; category_id: string; title: string; description: string | null; department_id: string | null; job_title_id: string | null; is_critical: boolean; relative_due_days: number | null; sort_order: number; active: boolean }
export interface ReadinessCheck {
  id: string; course_id: string; category_id: string; template_id: string | null; item_title: string; requirement_description: string | null;
  responsible_department_id: string | null; responsible_role_id: string | null; responsible_user_id: string | null; status: ReadinessStatus;
  is_critical: boolean; evidence_note: string | null; due_date: string | null; checked_by: string | null; checked_at: string | null; comments: string | null; sort_order: number;
}
export interface CourseReadiness { course_id: string; total_items: number; ready_items: number; partial_items: number; not_ready_items: number; na_items: number; open_critical: number; overdue_items: number }
export interface OpenCritical { id: string; title: string; status: ReadinessStatus; department: string | null; role: string | null; user: string | null; due_date: string | null }
export interface GoDecision {
  id: string; course_id: string; decision: "pending" | "go" | "no_go"; decision_reason: string; readiness_percentage: number | null; open_critical_items: OpenCritical[];
  open_items_count: number; is_override: boolean; override_justification: string | null; is_automatic: boolean; decision_maker_user_id: string | null; decided_at: string; review_due_at: string | null;
}
export type InstructorRole = "lead" | "assistant" | "safety" | "specialist" | "trainee";
export interface Instructor {
  id: string; instructor_code: string; full_name: string; phone: string | null; email: string | null; profile_id: string | null; qualifications: string | null;
  competencies: string[]; first_aid_expiry: string | null; availability_status: "available" | "limited" | "unavailable"; notes: string | null; status: "active" | "inactive";
  employment_type?: "staff" | "collaborator";
}
export interface CourseInstructorV {
  id: string; course_id: string; instructor_id: string; assigned_role: InstructorRole; assignment_status: "proposed" | "confirmed" | "declined" | "cancelled";
  briefing_status: "pending" | "done"; evaluation_status: "pending" | "done"; notes: string | null; instructor_code: string; full_name: string; phone: string | null;
  availability_status: Instructor["availability_status"]; first_aid_expiry: string | null; course_code: string; course_name: string; start_date: string; days: number;
  lifecycle_status: CourseLifecycle; conflicts: number; first_aid_expires: boolean;
}
export interface ParticipantProfile {
  id: string; participant_code: string; full_name: string; phone: string | null; email: string | null; organization: string | null; client_id: string | null;
  consent_status: "pending" | "given" | "refused" | "withdrawn"; data_privacy_status: "pending" | "accepted" | "declined"; notes: string | null; status: "active" | "inactive"; created_at: string;
}
export interface ParticipantSensitive { participant_id: string; emergency_contact_name: string | null; emergency_contact_phone: string | null; emergency_contact_relation: string | null; relevant_requirements: string | null }
export type RegistrationStatus = "invited" | "registered" | "confirmed" | "withdrawn" | "cancelled";
export interface CourseParticipantV {
  id: string; course_id: string; profile_id: string | null; full_name: string; phone: string | null; email: string | null; team: number;
  registration_status: RegistrationStatus; attendance_status: "pending" | "attending" | "partial" | "absent" | "completed"; group_id: string | null;
  pre_assessment_status: "pending" | "done" | "not_required"; post_assessment_status: "pending" | "done" | "not_required"; consent_status: ParticipantProfile["consent_status"];
  notes: string | null; participant_code: string | null; organization: string | null; group_name: string | null; has_emergency_contact: boolean | null; days_present: number; days_absent: number;
}
export interface ParticipantGroup { id: string; course_id: string; group_name: string; team_number: number | null; group_lead_instructor_id: string | null; capacity: number | null }
export interface AttendanceRecord { id: string; course_id: string; participant_id: string; session_date: string; attendance_status: "present" | "absent" | "late" | "excused"; notes: string | null }
