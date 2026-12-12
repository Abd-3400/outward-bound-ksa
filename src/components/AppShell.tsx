"use client";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3, Bell, Boxes, ClipboardList, CloudOff, Home, LogOut, Menu, RefreshCw, Tent, Users, Activity, History, Package,
  MessagesSquare, ListChecks, SlidersHorizontal, HelpCircle,
}  from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useOnline, usePending } from "@/lib/hooks";
import { flush } from "@/lib/offline";
import { ROLE_LABELS } from "@/lib/constants";
import type { Role } from "@/lib/types";
import { Logo, Spinner } from "./brand";
import { LangToggle } from "@/lib/i18n";

/** Phones show at most this many tabs; the rest move into the "المزيد" menu. */
const BOTTOM_MAX = 4;

interface NavItem { href: string; label: string; icon: ReactNode; roles: Role[] }

const NAV: NavItem[] = [
  // "/" for field-only staff; anyone with an ops role gets the operations home instead (see homeHref).
  { href: "/", label: "الرئيسية", icon: <Home className="h-6 w-6" />, roles: ["admin", "warehouse", "trainer", "bus_supervisor", "coordinator"] },
  { href: "/journey", label: "المتابعة", icon: <MessagesSquare className="h-6 w-6" />, roles: ["coordinator"] },
  { href: "/tasks", label: "المهام", icon: <ListChecks className="h-6 w-6" />, roles: ["coordinator"] },
  { href: "/courses", label: "الدورات", icon: <Tent className="h-6 w-6" />, roles: ["admin", "trainer", "bus_supervisor"] },
  { href: "/orders", label: "المعدات", icon: <ClipboardList className="h-6 w-6" />, roles: ["admin", "warehouse", "trainer"] },
  { href: "/stock", label: "المخزون", icon: <Boxes className="h-6 w-6" />, roles: ["admin", "warehouse"] },
  { href: "/reports", label: "التقارير", icon: <BarChart3 className="h-6 w-6" />, roles: ["admin", "coordinator"] },
];

const ADMIN_MENU: NavItem[] = [
  { href: "/journey", label: "متابعة المشاركين", icon: <MessagesSquare className="h-5 w-5" />, roles: ["admin"] },
  { href: "/tasks", label: "المهام", icon: <ListChecks className="h-5 w-5" />, roles: ["admin"] },
  { href: "/journey/simulator", label: "محاكي الرحلة", icon: <MessagesSquare className="h-5 w-5" />, roles: ["admin", "coordinator"] },
  { href: "/admin/journey", label: "إعدادات الرحلة", icon: <SlidersHorizontal className="h-5 w-5" />, roles: ["admin"] },
  { href: "/admin/faq", label: "الأسئلة الشائعة", icon: <HelpCircle className="h-5 w-5" />, roles: ["admin"] },
  { href: "/admin/users", label: "المستخدمون", icon: <Users className="h-5 w-5" />, roles: ["admin"] },
  { href: "/admin/items", label: "الأصناف والقواعد", icon: <Package className="h-5 w-5" />, roles: ["admin", "warehouse"] },
  { href: "/admin/activities", label: "مكتبة الأنشطة", icon: <Activity className="h-5 w-5" />, roles: ["admin"] },
  { href: "/audit", label: "سجل العمليات", icon: <History className="h-5 w-5" />, roles: ["admin", "warehouse"] },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { session, profile, loading, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const online = useOnline();
  const pending = usePending();
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  // Warm the offline cache with the pages this role uses in the field.
  useEffect(() => {
    if (!profile || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then((reg) =>
      reg.active?.postMessage({ type: "precache", urls: NAV.filter((n) => n.roles.includes(profile.role)).map((n) => n.href) }),
    ).catch(() => {});
  }, [profile]);

  useEffect(() => setMenu(false), [pathname]);

  // Unread notifications badge (journey staff and anyone who receives tasks).
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    const load = () => {
      if (!navigator.onLine) return;
      sb().from("notifications").select("id", { count: "exact", head: true }).eq("user_id", profile.id).is("read_at", null)
        .then(({ count }) => { if (alive && typeof count === "number") setUnread(count); });
    };
    load();
    const t = setInterval(load, 60_000);
    window.addEventListener("obksa-notif", load);
    window.addEventListener("focus", load);
    return () => { alive = false; clearInterval(t); window.removeEventListener("obksa-notif", load); window.removeEventListener("focus", load); };
  }, [profile, pathname]);

  if (loading || !session) return <Spinner />;
  if (!profile)
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <Spinner label="جارٍ تحميل الحساب..." />
        <p className="text-sm text-muted">إذا استمر ذلك، فقد لا يكون لحسابك ملف مستخدم بعد. تواصل مع المدير.</p>
        <button className="btn-ghost mt-4" onClick={signOut}>تسجيل الخروج</button>
      </div>
    );

  const hasOps = profile.role === "admin" || !!profile.ops_role_id;
  const home = hasOps ? "/ops" : "/";
  const nav = NAV.filter((n) => n.roles.includes(profile.role)).map((n) => (n.href === "/" ? { ...n, href: home } : n));
  const extra = ADMIN_MENU.filter((n) => n.roles.includes(profile.role) && !nav.some((m) => m.href === n.href));
  // Phones: keep the bar to BOTTOM_MAX tabs (+ "المزيد") so every tab fits on screen.
  const needMore = nav.length > BOTTOM_MAX + 1 || extra.length > 0;
  const bottom = needMore ? nav.slice(0, BOTTOM_MAX) : nav;
  const overflow = needMore ? nav.slice(BOTTOM_MAX) : [];
  const isActive = (href: string) => (href === "/" || href === "/ops" ? pathname === href || (href === "/ops" && pathname.startsWith("/ops")) : pathname.startsWith(href));

  return (
    <div className="min-h-screen pb-24 md:pb-8">
      <header className="app-header topo-dark sticky top-0 z-40 text-white shadow-md print:hidden">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
          <Link href={home} className="rounded-xl bg-white/95 px-2 py-1">
            <Logo className="h-8" />
          </Link>
          <nav className="mx-4 hidden flex-1 items-center gap-1 md:flex">
            {nav.map((n) => (
              <Link key={n.href} href={n.href} className={`rounded-xl px-3 py-2 text-sm font-semibold ${isActive(n.href) ? "bg-white/15" : "hover:bg-white/10"}`}>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ms-auto flex items-center gap-2">
            <Link href="/notifications" className="relative rounded-xl p-2 hover:bg-white/10" aria-label="الإشعارات">
              <Bell className="h-6 w-6" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -end-0.5 min-w-[20px] rounded-full bg-desert px-1 text-center text-[11px] font-bold leading-5">{unread > 99 ? "99+" : unread}</span>
              )}
            </Link>
            {(!online || pending > 0) && (
              <button
                onClick={() => void flush()}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${online ? "bg-desert" : "bg-white/15"}`}
                title="البيانات المحفوظة على الجهاز"
              >
                {online ? <RefreshCw className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
                {online ? `مزامنة ${pending}` : pending ? `دون اتصال · ${pending}` : "دون اتصال"}
              </button>
            )}
            <LangToggle className="rounded-full px-2.5 py-1 text-xs font-bold hover:bg-white/10" />
            <button onClick={() => setMenu((m) => !m)} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-white/10" aria-label="القائمة">
              <div className="hidden text-end leading-tight sm:block">
                <div className="text-sm font-semibold">{profile.full_name}</div>
                <div className="text-[11px] text-sand">{ROLE_LABELS[profile.role]}</div>
              </div>
              <Menu className="h-6 w-6" />
            </button>
          </div>
        </div>
        {menu && (
          <div className="absolute inset-x-0 top-full z-50 mx-auto max-w-6xl px-4">
            <div className="card ms-auto mt-2 max-h-[calc(100dvh-11rem)] w-72 overflow-y-auto p-2 text-ink md:max-h-[calc(100dvh-6rem)]">
              <div className="border-b border-sand px-3 py-2 sm:hidden">
                <div className="font-semibold">{profile.full_name}</div>
                <div className="text-xs text-muted">{ROLE_LABELS[profile.role]}</div>
              </div>
              {overflow.map((n) => (
                <Link key={n.href} href={n.href} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-sand-light md:hidden">
                  <span className="text-navy">{n.icon}</span>
                  {n.label}
                </Link>
              ))}
              {extra.map((n) => (
                <Link key={n.href} href={n.href} className="flex items-center gap-3 rounded-xl px-3 py-3 hover:bg-sand-light">
                  <span className="text-navy">{n.icon}</span>
                  {n.label}
                </Link>
              ))}
              {extra.length > 0 && <div className="my-1 border-t border-sand" />}
              <button onClick={signOut} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-danger hover:bg-sand-light">
                <LogOut className="h-5 w-5" /> تسجيل الخروج
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5">
        <Suspense fallback={<Spinner />}>{children}</Suspense>
      </main>

      {/* Bottom navigation (phones) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-sand bg-white/95 backdrop-blur md:hidden print:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex max-w-md">
          {bottom.map((n) => {
            const on = isActive(n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? "page" : undefined} className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-1.5 text-xs font-bold ${on ? "text-navy" : "text-ink/60"}`}>
                <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${on ? "bg-navy text-white" : ""}`}>{n.icon}</span>
                <span className="w-full truncate text-center">{n.label}</span>
              </Link>
            );
          })}
          {needMore && (
            <button onClick={() => setMenu((m) => !m)} className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-1.5 text-xs font-bold ${menu ? "text-navy" : "text-ink/60"}`}>
              <span className={`flex h-8 w-14 items-center justify-center rounded-full ${menu ? "bg-navy text-white" : ""}`}><Menu className="h-6 w-6" /></span>
              المزيد
            </button>
          )}
        </div>
      </nav>
    </div>
  );
}

export function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { profile } = useAuth();
  if (!profile) return null;
  if (!roles.includes(profile.role))
    return <div className="card p-6 text-center text-muted">هذه الصفحة غير متاحة لدورك.</div>;
  return <>{children}</>;
}
