"use client";
/**
 * One navigation for the whole platform (field app + operations).
 * Every screen is listed once, in a group, and shown only to the people who can use it.
 */
import { useEffect, useState, type ComponentType } from "react";
import {
  Activity, BarChart3, Boxes, Briefcase, ClipboardList, FileStack, HelpCircle, History, Home, LineChart, Gauge, Lightbulb, ListChecks,
  MessagesSquare, Package, PlayCircle, Settings2, ShieldAlert, SlidersHorizontal, Tent, Truck, Upload, UserCheck, Users, Inbox, Bug, UserCog,
} from "lucide-react";
import { sb } from "@/lib/supabase";
import type { Profile, Role } from "@/lib/types";

type Icon = ComponentType<{ className?: string }>;
export interface NavItem {
  href: string;
  label: string;
  /** Short label for the phone tab bar. */
  short?: string;
  icon: Icon;
  /** Field roles that see it (field screens). */
  roles?: Role[];
  /** Operations screens: needs operations access, plus this permission when given. */
  ops?: boolean;
  perm?: string;
  /** Day-to-day operations work: hidden from upper management, who only enter requests and read the numbers. */
  staff?: boolean;
  /** Other paths that belong to this screen (detail pages). */
  also?: string[];
}
export interface NavGroup { key: string; label: string; items: NavItem[] }

const ALL: Role[] = ["admin", "warehouse", "trainer", "bus_supervisor", "coordinator"];

export const GROUPS: NavGroup[] = [
  {
    key: "delivery", label: "المشاريع والكورسات", items: [
      { href: "/ops/projects", label: "طلبات التشغيل", short: "الطلبات", icon: Briefcase, ops: true, also: ["/ops/project", "/ops/program"] },
      { href: "/ops/courses", label: "البرامج والكورسات", short: "الكورسات", icon: Tent, ops: true, staff: true, also: ["/ops/course"] },
      { href: "/ops/tasks", label: "مركز المهام", short: "المهام", icon: ListChecks, ops: true, staff: true, also: ["/ops/task"] },
      { href: "/ops/participants", label: "المشاركون", icon: Users, ops: true, perm: "participants.view", also: ["/ops/participant"] },
      { href: "/ops/instructors", label: "المدربون", icon: UserCheck, ops: true, perm: "instructors.view", also: ["/ops/instructor"] },
    ],
  },
  {
    key: "field", label: "العمل الميداني", items: [
      { href: "/courses", label: "الكورسات الميدانية", short: "الكورسات", icon: Tent, roles: ["admin", "trainer", "bus_supervisor"], also: ["/course", "/evaluate", "/impressions", "/final-reports"] },
      { href: "/orders", label: "طلبات المعدات", short: "المعدات", icon: ClipboardList, roles: ["admin", "warehouse", "trainer"], also: ["/order"] },
      { href: "/stock", label: "المخزون", icon: Boxes, roles: ["admin", "warehouse"] },
      { href: "/journey", label: "متابعة المشاركين", short: "المتابعة", icon: MessagesSquare, roles: ["admin", "coordinator"] },
      { href: "/tasks", label: "مهام المتابعة", short: "مهامي", icon: ListChecks, roles: ["admin", "coordinator"] },
    ],
  },
  {
    key: "operations", label: "العمليات", items: [
      { href: "/ops/logistics", label: "اللوجستيات والأصول", icon: Truck, ops: true, perm: "logistics.view" },
      { href: "/ops/safety", label: "السلامة والجودة", icon: ShieldAlert, ops: true, perm: "safety.view", also: ["/ops/incident"] },
    ],
  },
  {
    key: "internal", label: "التطوير والأعمال الداخلية", items: [
      { href: "/ops/development", label: "مركز التطوير", icon: Lightbulb, ops: true, perm: "development.view", also: ["/ops/initiative"] },
      { href: "/ops/internal", label: "الأعمال الداخلية", icon: Inbox, ops: true, staff: true, also: ["/ops/meeting"] },
    ],
  },
  {
    key: "reports", label: "التقارير", items: [
      { href: "/ops/executive", label: "لوحة الإدارة العليا", icon: LineChart, ops: true, perm: "reports.view" },
      { href: "/ops/dashboards", label: "لوحات الإدارات", short: "اللوحات", icon: Gauge, ops: true },
      { href: "/ops/reports", label: "تقارير التشغيل", icon: BarChart3, ops: true, perm: "reports.view" },
      { href: "/reports", label: "تقارير التقييم الميداني", short: "التقارير", icon: BarChart3, roles: ["admin", "coordinator"] },
    ],
  },
  {
    key: "admin", label: "الإدارة والإعدادات", items: [
      { href: "/ops/settings", label: "الأقسام والأدوار والصلاحيات", icon: Settings2, ops: true, perm: "settings_any" },
      { href: "/ops/delegation", label: "تفويض الاعتماد", icon: UserCog, ops: true, staff: true },
      { href: "/admin/users", label: "حسابات المستخدمين", icon: Users, roles: ["admin"] },
      { href: "/ops/templates", label: "قوالب المهام والجاهزية", icon: FileStack, ops: true, perm: "templates.view" },
      { href: "/ops/import", label: "استيراد البيانات", icon: Upload, ops: true, perm: "import" },
      { href: "/admin/items", label: "الأصناف والقواعد", icon: Package, roles: ["admin", "warehouse"] },
      { href: "/admin/activities", label: "مكتبة الأنشطة", icon: Activity, roles: ["admin"] },
      { href: "/admin/journey", label: "إعدادات رحلة المشارك", icon: SlidersHorizontal, roles: ["admin"] },
      { href: "/admin/faq", label: "الأسئلة الشائعة", icon: HelpCircle, roles: ["admin"] },
      { href: "/journey/simulator", label: "محاكي الرحلة", icon: PlayCircle, roles: ["admin", "coordinator"] },
      { href: "/audit", label: "سجل العمليات", icon: History, roles: ["admin", "warehouse"] },
      { href: "/admin/errors", label: "أخطاء النظام", icon: Bug, roles: ["admin"] },
    ],
  },
];

/** Phone tab bar: the first four of these that the user can see. */
const BOTTOM_ORDER = ["/ops/tasks", "/ops/projects", "/ops/executive", "/ops/courses", "/courses", "/orders", "/journey", "/tasks", "/stock", "/reports"];

const SETTINGS_ANY = ["settings.manage", "users.manage", "roles.manage", "departments.manage"];
const IMPORT_ANY = ["clients.create", "suppliers.manage", "sites.manage", "assets.manage"];

export type Perms = "all" | Set<string>;
const CACHE = "obksa.navperms";

/** Light permission lookup for the menu. Cached so the field app still has a menu offline. */
export function useNavPerms(profile: Profile | null): Perms {
  const [perms, setPerms] = useState<Perms>(() => {
    if (typeof window === "undefined") return new Set();
    try { const c = JSON.parse(localStorage.getItem(CACHE) || "null"); if (c && profile && c.u === profile.id) return new Set<string>(c.k); } catch { /* ignore */ }
    return new Set();
  });
  useEffect(() => {
    if (!profile) return;
    if (profile.role === "admin") { setPerms("all"); return; }
    if (!profile.ops_role_id) { setPerms(new Set()); return; }
    if (!navigator.onLine) return;
    sb().rpc("my_permissions").then(({ data }) => {
      if (!data) return;
      const k = data as string[];
      setPerms(new Set(k));
      try { localStorage.setItem(CACHE, JSON.stringify({ u: profile.id, k })); } catch { /* ignore */ }
    });
  }, [profile]);
  return perms;
}

export function hasOps(profile: Profile) { return profile.role === "admin" || !!profile.ops_role_id; }

/** Upper management: may enter operating requests but has no task permissions (the operations team does the work). */
export function isRequester(perms: Perms) {
  return perms !== "all" && perms.has("projects.create") && ![...perms].some((k) => k.startsWith("tasks."));
}

export function buildNav(profile: Profile, perms: Perms) {
  const ops = hasOps(profile);
  const can = (p: string) => perms === "all" || perms.has(p);
  const requester = isRequester(perms);
  const visible = (n: NavItem) => {
    if (n.ops) {
      if (!ops) return false;
      if (n.staff && requester) return false;
      if (!n.perm) return true;
      if (n.perm === "settings_any") return SETTINGS_ANY.some(can);
      if (n.perm === "import") return IMPORT_ANY.some(can);
      return can(n.perm);
    }
    return (n.roles ?? ALL).includes(profile.role);
  };
  const home: NavItem = { href: ops ? "/ops" : "/", label: "الرئيسية", icon: Home };
  const groups = GROUPS.map((g) => ({ ...g, items: g.items.filter(visible) })).filter((g) => g.items.length);
  const flat = groups.flatMap((g) => g.items);
  const bottom: NavItem[] = [home];
  for (const h of BOTTOM_ORDER) {
    if (bottom.length >= 4) break;
    const it = flat.find((x) => x.href === h);
    // never two "courses" tabs side by side
    if (it && !(h === "/courses" && bottom.some((b) => b.href === "/ops/courses"))) bottom.push(it);
  }
  return { home, groups, flat, bottom };
}

/** The menu item that owns the current path (longest match wins). */
export function activeHref(path: string, home: NavItem, flat: NavItem[]) {
  if (path === home.href) return home.href;
  let best = "", len = 0;
  for (const n of flat) for (const p of [n.href, ...(n.also ?? [])]) {
    if ((path === p || path.startsWith(p + "/")) && p.length > len) { best = n.href; len = p.length; }
  }
  if (!best && path.startsWith("/ops")) return home.href;
  return best;
}
