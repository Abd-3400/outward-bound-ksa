import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { adminClient, caller } from "@/lib/server";
import type { Role } from "@/lib/types";

const ROLES: Role[] = ["admin", "warehouse", "trainer", "bus_supervisor", "coordinator"];

/** Create a user (login + profile). Admin only. */
export async function POST(req: Request) {
  const rl = await limit(req, "admin-users", 20, 60); if (rl) return rl;
  const me = await caller(req);
  if (!me || me.profile.role !== "admin") return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  const body = (await req.json()) as { email?: string; password?: string; full_name?: string; phone?: string; role?: Role };
  if (!body.email || !body.password || !body.full_name || !body.role || !ROLES.includes(body.role))
    return NextResponse.json({ error: "البيانات غير مكتملة" }, { status: 400 });
  if (body.password.length < 8) return NextResponse.json({ error: "كلمة المرور 8 أحرف على الأقل" }, { status: 400 });
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({ email: body.email.trim(), password: body.password, email_confirm: true });
  if (error || !data.user) return NextResponse.json({ error: error?.message ?? "تعذّر إنشاء المستخدم" }, { status: 400 });
  const { error: pErr } = await admin.from("profiles").insert({
    id: data.user.id, full_name: body.full_name.trim(), email: body.email.trim(), phone: body.phone || null, role: body.role,
  });
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return NextResponse.json({ error: pErr.message }, { status: 400 });
  }
  return NextResponse.json({ id: data.user.id });
}

/** Reset a user's password. Admin only. */
export async function PATCH(req: Request) {
  const rl = await limit(req, "admin-users", 20, 60); if (rl) return rl;
  const me = await caller(req);
  if (!me || me.profile.role !== "admin") return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  const body = (await req.json()) as { id?: string; password?: string };
  if (!body.id || !body.password || body.password.length < 8) return NextResponse.json({ error: "كلمة المرور 8 أحرف على الأقل" }, { status: 400 });
  const { error } = await adminClient().auth.admin.updateUserById(body.id, { password: body.password });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}
