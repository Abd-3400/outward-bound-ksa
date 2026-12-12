import "server-only";
import * as webpush from "web-push";
import type { Ctx } from "./context";
import { prefFor, type NotifPrefs } from "../shared";

interface NotifyArgs {
  kind: string;
  title: string;
  body?: string;
  link?: string;
  courseId?: string | null;
  userIds?: string[];
  dedupeKey?: string;
}

/** Coordinators responsible for a course: the assigned one, else every coordinator, else the admins. */
export async function responsibleStaff(ctx: Ctx, courseId?: string | null): Promise<string[]> {
  if (courseId) {
    const { data: c } = await ctx.db.from("courses").select("coordinator_id").eq("id", courseId).maybeSingle<{ coordinator_id: string | null }>();
    if (c?.coordinator_id) {
      const { data: p } = await ctx.db.from("profiles").select("id").eq("id", c.coordinator_id).eq("active", true).maybeSingle();
      if (p) return [c.coordinator_id];
    }
  }
  const { data: coords } = await ctx.db.from("profiles").select("id").eq("role", "coordinator").eq("active", true);
  if (coords?.length) return coords.map((x) => x.id as string);
  const { data: admins } = await ctx.db.from("profiles").select("id").eq("role", "admin").eq("active", true);
  return (admins ?? []).map((x) => x.id as string);
}

let vapidReady: boolean | null = null;
function vapid() {
  if (vapidReady !== null) return vapidReady;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return (vapidReady = false);
  webpush.setVapidDetails(process.env.NEXT_PUBLIC_SITE_URL || "https://outward-bound-ksa.vercel.app", pub, priv);
  return (vapidReady = true);
}

async function sendEmail(to: string, subject: string, text: string): Promise<string> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return "not_configured";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, text }),
  });
  return res.ok ? "sent" : `failed:${res.status}`;
}

/** In-app notification + push + email, following each user's preferences. */
export async function notify(ctx: Ctx, a: NotifyArgs) {
  const users = a.userIds?.length ? a.userIds : await responsibleStaff(ctx, a.courseId);
  if (!users.length) return 0;
  const [{ data: prefRows }, { data: profiles }] = await Promise.all([
    ctx.db.from("notification_prefs").select("user_id,prefs,email").in("user_id", users),
    ctx.db.from("profiles").select("id,email").in("id", users),
  ]);
  const prefs = new Map((prefRows ?? []).map((r) => [r.user_id as string, r as { prefs: NotifPrefs; email: string | null }]));
  let created = 0;
  for (const uid of users) {
    const pr = prefFor(prefs.get(uid)?.prefs, a.kind);
    const { data: row, error } = await ctx.db
      .from("notifications")
      .insert({
        user_id: uid, kind: a.kind, title: a.title, body: a.body ?? null, link: a.link ?? null, dedupe_key: a.dedupeKey ?? null,
        read_at: pr.in_app ? null : ctx.now.toISOString(), created_at: ctx.now.toISOString(),
      })
      .select("id")
      .single();
    if (error) continue; // duplicate (already notified) or user removed
    created++;
    let pushStatus: string | null = null;
    let emailStatus: string | null = null;
    if (pr.push) {
      if (!vapid()) pushStatus = "not_configured";
      else {
        const { data: subs } = await ctx.db.from("push_subscriptions").select("*").eq("user_id", uid);
        let ok = 0;
        for (const s of subs ?? []) {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ title: a.title, body: a.body ?? "", url: a.link ?? "/notifications", tag: a.dedupeKey ?? row.id }),
              { TTL: 3600 * 12 },
            );
            ok++;
          } catch (e) {
            const code = (e as { statusCode?: number }).statusCode;
            if (code === 404 || code === 410) await ctx.db.from("push_subscriptions").delete().eq("id", s.id);
          }
        }
        pushStatus = subs?.length ? `sent:${ok}/${subs.length}` : "no_device";
      }
    }
    if (pr.email && ctx.settings.email_enabled) {
      const to = prefs.get(uid)?.email || (profiles ?? []).find((p) => p.id === uid)?.email;
      emailStatus = to ? await sendEmail(to, a.title, `${a.body ?? ""}\n\n${ctx.site}${a.link ?? "/notifications"}`) : "no_email";
    }
    if (pushStatus || emailStatus) await ctx.db.from("notifications").update({ push_status: pushStatus, email_status: emailStatus }).eq("id", row.id);
  }
  return created;
}

/**
 * Operations notifications are written by database triggers (kinds "ops_…"), so nothing sends them
 * to phones. Each scheduler tick pushes the new ones to the user's devices, following their
 * preferences. Quiet hours hold them until morning. Only the last two days are considered.
 */
export async function pushOpsNotifications(ctx: Ctx): Promise<number> {
  if (!vapid()) return 0;
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Riyadh", hour: "2-digit", hour12: false }).format(ctx.now)) % 24;
  const { quiet_start: qs, quiet_end: qe } = ctx.settings;
  const quiet = qs > qe ? hour >= qs || hour < qe : hour >= qs && hour < qe;
  if (quiet) return 0;
  const since = new Date(ctx.now.getTime() - 2 * 86400_000).toISOString();
  const { data: rows } = await ctx.db.from("notifications")
    .select("id,user_id,kind,title,body,link,dedupe_key")
    .like("kind", "ops_%").is("push_status", null).is("read_at", null).gte("created_at", since)
    .order("created_at").limit(300);
  if (!rows?.length) return 0;
  const users = [...new Set(rows.map((r) => r.user_id as string))];
  const [{ data: prefRows }, { data: subs }] = await Promise.all([
    ctx.db.from("notification_prefs").select("user_id,prefs").in("user_id", users),
    ctx.db.from("push_subscriptions").select("*").in("user_id", users),
  ]);
  const prefs = new Map((prefRows ?? []).map((r) => [r.user_id as string, r.prefs as NotifPrefs]));
  let sent = 0;
  for (const n of rows) {
    let status: string;
    if (!prefFor(prefs.get(n.user_id), n.kind).push) status = "off";
    else {
      const mine = (subs ?? []).filter((s) => s.user_id === n.user_id);
      let ok = 0;
      for (const s of mine) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: n.title, body: n.body ?? "", url: n.link ?? "/notifications", tag: n.dedupe_key ?? n.id }),
            { TTL: 3600 * 12 },
          );
          ok++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await ctx.db.from("push_subscriptions").delete().eq("id", s.id);
        }
      }
      status = mine.length ? `sent:${ok}/${mine.length}` : "no_device";
      if (ok) sent++;
    }
    await ctx.db.from("notifications").update({ push_status: status }).eq("id", n.id);
  }
  return sent;
}
