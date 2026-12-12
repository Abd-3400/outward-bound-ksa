"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, Upload, Lightbulb, MessagesSquare, Briefcase, Building2, FileStack, Gauge, ListChecks, Search, Settings2, ShieldAlert, Tent, Truck, Wallet, UserCheck, Users } from "lucide-react";
import { OpsProvider, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { Spinner } from "@/components/brand";

const NAV = [
  { href: "/ops", label: "لوحة التشغيل", icon: Gauge, perm: null },
  { href: "/ops/projects", label: "المشاريع", icon: Briefcase, perm: null },
  { href: "/ops/courses", label: "البرامج والكورسات", icon: Tent, perm: null },
  { href: "/ops/tasks", label: "مركز المهام", icon: ListChecks, perm: null },
  { href: "/ops/participants", label: "المشاركون", icon: Users, perm: "participants.view" },
  { href: "/ops/instructors", label: "المدربون", icon: UserCheck, perm: "instructors.view" },
  { href: "/ops/logistics", label: "اللوجستيات والأصول", icon: Truck, perm: null },
  { href: "/ops/safety", label: "السلامة والجودة", icon: ShieldAlert, perm: null },
  { href: "/ops/finance", label: "المالية", icon: Wallet, perm: null },
  { href: "/ops/development", label: "مركز التطوير", icon: Lightbulb, perm: null },
  { href: "/ops/internal", label: "الأعمال الداخلية", icon: MessagesSquare, perm: null },
  { href: "/ops/reports", label: "تقارير التشغيل", icon: BarChart3, perm: "reports.view" },
  { href: "/ops/import", label: "استيراد البيانات", icon: Upload, perm: null },
  { href: "/ops/clients", label: "العملاء", icon: Building2, perm: "clients.view" },
  { href: "/ops/templates", label: "القوالب", icon: FileStack, perm: "templates.view" },
  { href: "/ops/settings", label: "الإعدادات والصلاحيات", icon: Settings2, perm: "settings_any" },
] as const;

export default function OpsLayout({ children }: { children: ReactNode }) {
  return <OpsProvider><Shell>{children}</Shell></OpsProvider>;
}

function Shell({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const ops = useOps();
  const path = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  if (!profile) return null;
  const allowed = profile.role === "admin" || !!profile.ops_role_id;
  if (!allowed) return <div className="card p-6 text-center text-muted">منظومة التشغيل متاحة لمن لديه دور تشغيلي. اطلب من مدير النظام إسناد دور لك.</div>;
  if (!ops.ready) return <Spinner label="جارٍ تحميل منظومة التشغيل…" />;
  const show = (p: string | null) => !p || (p === "settings_any" ? ["settings.manage", "users.manage", "roles.manage", "departments.manage"].some(ops.can) : ops.can(p));
  const active = (href: string) => (href === "/ops" ? path === "/ops" : path.startsWith(href) || (href === "/ops/projects" && path.startsWith("/ops/project")) || (href === "/ops/courses" && (path.startsWith("/ops/course") || path.startsWith("/ops/program"))) || (href === "/ops/tasks" && path.startsWith("/ops/task")) || (href === "/ops/participants" && path.startsWith("/ops/participant")) || (href === "/ops/instructors" && path.startsWith("/ops/instructor")) || (href === "/ops/safety" && path.startsWith("/ops/incident")) || (href === "/ops/finance" && path.startsWith("/ops/budget")) || (href === "/ops/development" && path.startsWith("/ops/initiative")) || (href === "/ops/internal" && path.startsWith("/ops/meeting")));
  return (
    <div className="flex flex-col gap-4 md:flex-row">
      <aside className="md:w-56 md:shrink-0">
        <form className="relative mb-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) router.push(`/ops/search?q=${encodeURIComponent(q.trim())}`); }}>
          <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-muted" />
          <input className="input h-10 ps-9 text-sm" placeholder="بحث بالكود أو الاسم…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث شامل" />
        </form>
        <nav className="flex gap-1 overflow-x-auto pb-1 md:sticky md:top-20 md:flex-col md:overflow-visible">
          {NAV.filter((n) => show(n.perm)).map((n) => (
            <Link key={n.href} href={n.href} className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${active(n.href) ? "bg-navy text-white" : "text-ink hover:bg-sand-light"}`}>
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <section className="min-w-0 flex-1">{children}</section>
    </div>
  );
}
