"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, CheckCheck, Smartphone } from "lucide-react";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { NOTIFICATION_KINDS, fmtRiyadh, prefFor, type NotifPrefs } from "@/lib/journey/shared";
import type { AppNotification } from "@/lib/types";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function urlB64(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

export default function NotificationsPage() {
  const toast = useToast();
  const { profile } = useAuth();
  const list = useCached<AppNotification[]>(profile ? "notif:" + profile.id : null, () => sb().from("notifications").select("*").eq("user_id", profile!.id).order("created_at", { ascending: false }).limit(200));
  const prefs = useCached<{ prefs: NotifPrefs; email: string | null } | null>(profile ? "notif-prefs:" + profile.id : null, () => sb().from("notification_prefs").select("prefs,email").eq("user_id", profile!.id).maybeSingle());
  const [tab, setTab] = useState<"inbox" | "settings">("inbox");
  const [pushState, setPushState] = useState<"unsupported" | "off" | "on" | "denied">("off");

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !VAPID) return setPushState("unsupported");
    if (Notification.permission === "denied") return setPushState("denied");
    navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setPushState(s ? "on" : "off")).catch(() => setPushState("off"));
  }, []);

  if (!profile) return null;
  const unread = (list.data ?? []).filter((n) => !n.read_at).length;

  const markAll = async () => {
    await sb().from("notifications").update({ read_at: new Date().toISOString() }).eq("user_id", profile.id).is("read_at", null);
    void list.reload();
    window.dispatchEvent(new Event("obksa-notif"));
  };
  const open = async (n: AppNotification) => {
    if (!n.read_at) {
      await sb().from("notifications").update({ read_at: new Date().toISOString() }).eq("id", n.id);
      window.dispatchEvent(new Event("obksa-notif"));
    }
  };
  const savePrefs = async (next: NotifPrefs, email?: string | null) => {
    const { error } = await sb().from("notification_prefs").upsert({ user_id: profile.id, prefs: next, email: email === undefined ? prefs.data?.email ?? null : email, updated_at: new Date().toISOString() });
    if (error) return toast(error.message, "err");
    void prefs.reload();
  };
  const enablePush = async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setPushState(perm === "denied" ? "denied" : "off");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(VAPID) }));
      const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      const { error } = await sb().from("push_subscriptions").upsert({ user_id: profile.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, user_agent: navigator.userAgent.slice(0, 200) }, { onConflict: "endpoint" });
      if (error) throw new Error(error.message);
      setPushState("on");
      toast("تم تفعيل الإشعارات على هذا الجهاز ✓");
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const disablePush = async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      await sb().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setPushState("off");
  };

  const p = prefs.data?.prefs ?? {};
  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="الإشعارات" subtitle={unread ? `${unread} غير مقروءة` : "لا توجد إشعارات جديدة"} actions={tab === "inbox" && unread ? <button className="btn-ghost btn-sm" onClick={markAll}><CheckCheck className="h-4 w-4" /> قراءة الكل</button> : undefined} />
      <div className="flex gap-2">
        <button className={`chip ${tab === "inbox" ? "bg-navy text-white" : "bg-white"}`} onClick={() => setTab("inbox")}><Bell className="h-4 w-4" /> الوارد</button>
        <button className={`chip ${tab === "settings" ? "bg-navy text-white" : "bg-white"}`} onClick={() => setTab("settings")}>التفضيلات</button>
      </div>

      {tab === "inbox" && (
        <div className="card divide-y divide-sand overflow-hidden">
          {list.loading && !list.data && <Spinner />}
          {(list.data ?? []).map((n) => {
            const inner = (
              <div className={`flex gap-3 p-4 ${n.read_at ? "" : "bg-desert-light/10"}`}>
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-desert"}`} />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{n.title}</div>
                  {n.body && <p className="mt-0.5 whitespace-pre-wrap text-sm text-muted">{n.body}</p>}
                  <div className="mt-1 text-[11px] text-muted">{fmtRiyadh(n.created_at)}</div>
                </div>
              </div>
            );
            return n.link ? <Link key={n.id} href={n.link} onClick={() => open(n)} className="block hover:bg-sand-light/50">{inner}</Link> : <div key={n.id} onClick={() => open(n)}>{inner}</div>;
          })}
          {list.data && !list.data.length && <p className="p-8 text-center text-sm text-muted">لا توجد إشعارات بعد.</p>}
        </div>
      )}

      {tab === "settings" && (
        <div className="space-y-4">
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <Smartphone className="h-6 w-6 text-navy" />
            <div className="flex-1 text-sm">
              <b>إشعارات الجوال (Push)</b>
              <div className="text-muted">
                {pushState === "on" ? "مفعّلة على هذا الجهاز." : pushState === "denied" ? "رفض المتصفح الإشعارات — فعّلها من إعدادات المتصفح." : pushState === "unsupported" ? "هذا المتصفح لا يدعم الإشعارات (على iPhone: أضف التطبيق إلى الشاشة الرئيسية أولًا)." : "غير مفعّلة على هذا الجهاز."}
              </div>
            </div>
            {pushState === "off" && <button className="btn-primary btn-sm" onClick={enablePush}><BellRing className="h-4 w-4" /> تفعيل</button>}
            {pushState === "on" && <button className="btn-ghost btn-sm" onClick={disablePush}>إيقاف</button>}
          </div>

          <div className="card overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="bg-sand/60 text-xs"><tr><th className="p-3 text-start">الإشعار</th><th className="p-3">داخل التطبيق</th><th className="p-3">الجوال</th><th className="p-3">البريد</th></tr></thead>
              <tbody className="divide-y divide-sand">
                {NOTIFICATION_KINDS.map((k) => {
                  const v = prefFor(p, k.id);
                  const set = (ch: "in_app" | "push" | "email", val: boolean) => savePrefs({ ...p, [k.id]: { ...v, [ch]: val } });
                  return (
                    <tr key={k.id}>
                      <td className="p-3"><div className="font-semibold">{k.label}</div><div className="text-xs text-muted">{k.hint}</div></td>
                      {(["in_app", "push", "email"] as const).map((ch) => <td key={ch} className="p-3 text-center"><input type="checkbox" className="h-5 w-5" checked={v[ch]} onChange={(e) => set(ch, e.target.checked)} /></td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="card p-4">
            <label className="text-sm font-semibold">بريد الإشعارات (اختياري)</label>
            <div className="mt-2 flex gap-2">
              <input className="input flex-1" dir="ltr" type="email" defaultValue={prefs.data?.email ?? profile.email ?? ""} id="notif-email" />
              <button className="btn-ghost" onClick={() => savePrefs(p, (document.getElementById("notif-email") as HTMLInputElement).value || null).then(() => toast("تم الحفظ ✓"))}>حفظ</button>
            </div>
            <p className="mt-2 text-xs text-muted">يُرسل البريد فقط إذا فعّل المدير البريد في إعدادات الرحلة وأُعدّ مزوّد البريد.</p>
          </div>
        </div>
      )}
    </div>
  );
}
