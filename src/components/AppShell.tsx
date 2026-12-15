"use client";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronDown, CloudOff, LogOut, Menu, PlayCircle, RefreshCw, Search, X } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useOnline, usePending } from "@/lib/hooks";
import { flush } from "@/lib/offline";
import { ROLE_LABELS } from "@/lib/constants";
import type { Role } from "@/lib/types";
import { Logo, Spinner } from "./brand";
import { LangToggle } from "@/lib/i18n";
import { activeHref, buildNav, hasOps, useMyUnit, useNavPerms, type NavItem } from "@/lib/nav";
import { TourRunner, startTour } from "./Tour";

const FOLD = "obksa.navfold";

export function AppShell({ children }: { children: ReactNode }) {
  const { session, profile, loading, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const online = useOnline();
  const pending = usePending();
  const perms = useNavPerms(profile);
  const unit = useMyUnit(profile);
  const [drawer, setDrawer] = useState(false);
  const [fold, setFold] = useState<string[]>([]);
  // Settings start folded so the menu stays short for daily work; the user's choice is remembered.
  useEffect(() => { try { setFold(JSON.parse(localStorage.getItem(FOLD) || '["admin"]')); } catch { /* ignore */ } }, []);
  const toggleGroup = (k: string) => setFold((f) => { const n = f.includes(k) ? f.filter((x) => x !== k) : [...f, k]; try { localStorage.setItem(FOLD, JSON.stringify(n)); } catch { /* ignore */ } return n; });

  useEffect(() => {
    if (!loading && !session) router.replace("/login");
  }, [loading, session, router]);

  // Warm the offline cache with the field pages this role uses.
  useEffect(() => {
    if (!profile || !("serviceWorker" in navigator)) return;
    const nav = buildNav(profile, new Set());
    navigator.serviceWorker.ready.then((reg) =>
      reg.active?.postMessage({ type: "precache", urls: ["/", ...nav.flat.filter((n) => !n.ops).map((n) => n.href)] }),
    ).catch(() => {});
  }, [profile]);

  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => { document.body.style.overflow = drawer ? "hidden" : ""; }, [drawer]);

  // Unread notifications badge.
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

  const { home, groups, flat, bottom } = buildNav(profile, perms, unit);
  const current = activeHref(pathname, home, flat);
  const ops = hasOps(profile);

  const menu = (
    <NavMenu groups={groups} home={home} current={current} fold={fold} onToggle={toggleGroup} search={ops} onSearch={(q) => router.push(`/ops/search?q=${encodeURIComponent(q)}`)} onClose={() => setDrawer(false)} />
  );

  return (
    <div className="min-h-screen pb-24 md:pb-8">
      <header className="app-header topo-dark sticky top-0 z-40 text-white shadow-md print:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
          <Link href={home.href} className="rounded-xl bg-white/95 px-2 py-1" aria-label="الرئيسية">
            <Logo className="h-8" />
          </Link>
          <div className="ms-auto flex items-center gap-1.5">
            {(!online || pending > 0) && (
              <button
                onClick={() => void flush()}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${online ? "bg-desert" : "bg-white/15"}`}
                title="البيانات المحفوظة على الجهاز" data-tour="sync"
              >
                {online ? <RefreshCw className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
                {online ? `مزامنة ${pending}` : pending ? `دون اتصال · ${pending}` : "دون اتصال"}
              </button>
            )}
            <Link href="/notifications" className="relative rounded-xl p-2 hover:bg-white/10" aria-label="الإشعارات" data-tour="bell">
              <Bell className="h-6 w-6" />
              {unread > 0 && (
                <span className="absolute -top-0.5 -end-0.5 min-w-[20px] rounded-full bg-desert px-1 text-center text-[11px] font-bold leading-5">{unread > 99 ? "99+" : unread}</span>
              )}
            </Link>
            <LangToggle data-tour="lang" className="rounded-full px-2.5 py-1 text-xs font-bold hover:bg-white/10" />
            <div className="hidden items-center gap-2 border-s border-white/20 ps-3 md:flex">
              <div className="text-end leading-tight">
                <div className="text-sm font-semibold">{profile.full_name}</div>
                <div className="text-[11px] text-sand">{ROLE_LABELS[profile.role]}</div>
              </div>
              <button onClick={signOut} className="rounded-xl p-2 hover:bg-white/10" aria-label="تسجيل الخروج" title="تسجيل الخروج"><LogOut className="h-5 w-5" /></button>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl gap-6 px-4">
        {/* Side menu (desktop) */}
        <aside data-tour="sidebar" className="sticky top-[72px] hidden max-h-[calc(100vh-80px)] w-60 shrink-0 overflow-y-auto py-5 md:block print:hidden">{menu}</aside>
        <main className="min-w-0 flex-1 py-5">
          <Suspense fallback={<Spinner />}>{children}</Suspense>
        </main>
      </div>

      <TourRunner userId={profile.id} role={profile.role} hasOps={ops} />

      {/* Full menu (phones) */}
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden print:hidden" role="dialog" aria-modal="true" aria-label="القائمة">
          <div className="ob-overlay absolute inset-0 bg-ink/40" onClick={() => setDrawer(false)} />
          <div className="ob-drawer absolute inset-y-0 start-0 flex w-[86%] max-w-sm flex-col bg-white shadow-xl">
            <div className="flex items-center gap-3 border-b border-sand px-4 py-3" style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
              <div className="min-w-0 flex-1">
                <div className="truncate font-bold">{profile.full_name}</div>
                <div className="text-xs text-muted">{ROLE_LABELS[profile.role]}</div>
              </div>
              <button onClick={() => setDrawer(false)} className="rounded-xl p-2 hover:bg-sand-light" aria-label="إغلاق"><X className="h-6 w-6" /></button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-3">{menu}</div>
            <button onClick={signOut} className="flex items-center gap-3 border-t border-sand px-6 py-4 font-semibold text-danger" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
              <LogOut className="h-5 w-5" /> تسجيل الخروج
            </button>
          </div>
        </div>
      )}

      {/* Tab bar (phones) */}
      <nav data-tour="tabbar" className="fixed inset-x-0 bottom-0 z-40 border-t border-sand bg-white/95 backdrop-blur md:hidden print:hidden" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="mx-auto flex max-w-md">
          {bottom.map((n) => (
            <Tab key={n.href} href={n.href} on={current === n.href} icon={<n.icon className="h-6 w-6" />} label={n.short ?? n.label} />
          ))}
          <button onClick={() => setDrawer(true)} data-tour="menu-btn" className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-1.5 text-xs font-bold ${drawer || (current && !bottom.some((b) => b.href === current)) ? "text-navy" : "text-ink/60"}`}>
            <span className={`flex h-8 w-14 items-center justify-center rounded-full ${current && !bottom.some((b) => b.href === current) ? "bg-navy/10" : ""}`}><Menu className="h-6 w-6" /></span>
            المزيد
          </button>
        </div>
      </nav>
    </div>
  );
}

function Tab({ href, on, icon, label }: { href: string; on: boolean; icon: ReactNode; label: string }) {
  return (
    <Link href={href} aria-current={on ? "page" : undefined} data-tour={"tab:" + href} className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-1.5 text-xs font-bold ${on ? "text-navy" : "text-ink/60"}`}>
      <span className={`flex h-8 w-14 items-center justify-center rounded-full transition ${on ? "bg-navy text-white" : ""}`}>{icon}</span>
      <span className="w-full truncate text-center">{label}</span>
    </Link>
  );
}

function NavMenu({ groups, home, current, fold, onToggle, search, onSearch, onClose }: {
  groups: { key: string; label: string; items: NavItem[] }[]; home: NavItem; current: string; fold: string[];
  onToggle: (k: string) => void; search: boolean; onSearch: (q: string) => void; onClose?: () => void;
}) {
  const [q, setQ] = useState("");
  const link = (n: NavItem) => (
    <Link key={n.href} href={n.href} aria-current={current === n.href ? "page" : undefined} data-tour={"nav:" + n.href}
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold ${current === n.href ? "bg-navy text-white" : "text-ink hover:bg-sand-light"}`}>
      <n.icon className="h-[18px] w-[18px] shrink-0" /> <span className="truncate">{n.label}</span>
    </Link>
  );
  return (
    <nav className="space-y-3" aria-label="القائمة الرئيسية">
      {search && (
        <form className="relative" data-tour="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) onSearch(q.trim()); }}>
          <Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-muted" />
          <input className="input h-10 ps-9 text-sm" placeholder="بحث بالكود أو الاسم…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="بحث شامل" />
        </form>
      )}
      <div>{link(home)}</div>
      {groups.map((g) => {
        const closed = fold.includes(g.key) && !g.items.some((n) => n.href === current);
        return (
          <div key={g.key}>
            {groups.length > 1 && (
              <button onClick={() => onToggle(g.key)} className="flex w-full items-center justify-between px-3 pb-1 text-[11px] font-bold text-muted hover:text-ink" aria-expanded={!closed}>
                {g.label}
                <ChevronDown className={`h-3.5 w-3.5 transition ${closed ? "-rotate-90 rtl:rotate-90" : ""}`} />
              </button>
            )}
            {!closed && <div className="space-y-0.5">{g.items.map(link)}</div>}
          </div>
        );
      })}
      <button onClick={() => { onClose?.(); setTimeout(startTour, 50); }} className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-desert hover:bg-sand-light" data-tour="tour-btn">
        <PlayCircle className="h-[18px] w-[18px] shrink-0" /> جولة تعريفية
      </button>
    </nav>
  );
}

export function RoleGate({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { profile } = useAuth();
  if (!profile) return null;
  if (!roles.includes(profile.role))
    return <div className="card p-6 text-center text-muted">هذه الصفحة غير متاحة لدورك.</div>;
  return <>{children}</>;
}
