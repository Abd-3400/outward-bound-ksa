/**
 * Seed demo data:  npm run seed
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local (or .env).
 * Safe to run more than once: users/items/activities are reused; a fresh demo course is only
 * created if one with the same name does not exist.
 *
 * Passwords: every new demo user gets its own strong random password. They are written to
 * demo-credentials.local.txt (git-ignored) — never printed, never committed.
 * To give EXISTING demo users new random passwords:  RESET_DEMO_PASSWORDS=1 npm run seed
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "node:crypto";
import { appendFileSync } from "node:fs";

config({ path: ".env.local" });
config();

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("✗ Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const CRED_FILE = "demo-credentials.local.txt";
const RESET = process.env.RESET_DEMO_PASSWORDS === "1";

/** 20-char password with upper, lower, digit and symbol (no look-alike characters). */
function strongPassword() {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#%*-_+="];
  const all = sets.join("");
  const chars = sets.map((s) => s[randomInt(s.length)]);
  while (chars.length < 20) chars.push(all[randomInt(all.length)]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
const issued: { email: string; role: string; password: string }[] = [];
const USERS = [
  { email: "admin@example.com", full_name: "عبدالله المدير", role: "admin", phone: "0500000001" },
  { email: "warehouse@example.com", full_name: "فهد مسؤول المستودع", role: "warehouse", phone: "0500000002" },
  { email: "trainer1@example.com", full_name: "نورة القحطاني", role: "trainer", phone: "0500000003" },
  { email: "trainer2@example.com", full_name: "خالد الحربي", role: "trainer", phone: "0500000004" },
  { email: "bus@example.com", full_name: "سعد مشرف الباص", role: "bus_supervisor", phone: "0500000005" },
  { email: "coordinator@example.com", full_name: "منى منسقة المشاركين", role: "coordinator", phone: "0500000006" },
] as const;

const FAQS: [string | null, string, string, string][] = [
  // [course? (null = general), category, question, answer]
  [null, "what_to_bring", "وش أجيب معي؟", "حذاء مشي مغلق، ملابس مريحة تكفي أيام المعسكر، جاكيت خفيف للمساء، قبعة وواقي شمس، أدويتك الشخصية، وشاحن متنقل. المعدات الجماعية (الخيام وأكياس النوم) نوفرها نحن."],
  [null, "location", "وين نقطة التجمع؟", "نقطة التجمع وموعد الباص مذكورة في رسالة التذكير، ومعها رابط الموقع على الخرائط. احرص تكون موجود قبل الموعد بـ 15 دقيقة."],
  [null, "dates", "متى نرجع؟", "الرجوع في آخر يوم من المعسكر، ويوصل الباص نقطة التجمع عادة قبل المغرب. نرسل لك الموعد الدقيق مع التذكير."],
  [null, "food", "هل الأكل متوفر؟", "نعم، كل الوجبات والماء متوفرة طوال المعسكر. إذا عندك حساسية من أكل معيّن بلّغنا مسبقًا."],
  [null, "contact", "هل أقدر آخذ جوالي؟", "تقدر تاخذه، لكن الشبكة ضعيفة في الموقع ونشجع على الابتعاد عنه أثناء الأنشطة. يُحفظ مع المدرب إذا رغبت."],
  [null, "transport", "هل فيه باص؟", "نعم، الباص يطلع من نقطة التجمع في الموعد المحدد ويرجعكم لنفس النقطة."],
  [null, "what_to_wear", "وش ألبس؟", "ملابس رياضية مريحة بأكمام، وحذاء مشي مغلق. الليل بارد فخذ جاكيت أو طبقة إضافية."],
];

// [name_ar, name_en, category, rule_type, rule_value, stock, low]
const ITEMS: [string, string, string, string, number, number, number][] = [
  ["حقائب الظهر", "Backpacks", "individual", "per_participant", 1, 60, 10],
  ["سجادة يوغا", "Yoga mats", "individual", "per_participant", 1, 60, 10],
  ["أكياس النوم", "Sleeping bags", "individual", "per_participant", 1, 60, 10],
  ["بطانة كيس النوم", "Sleeping bag liners", "individual", "per_participant", 1, 60, 10],
  ["معاطف المطر", "Rain jackets", "individual", "per_participant", 1, 50, 10],
  ["زجاجات مياه (1 لتر)", "Water bottles 1L", "individual", "per_participant", 1, 80, 15],
  ["أوعية طعام", "Food bowls", "individual", "per_participant", 1, 60, 10],
  ["أكواب", "Cups", "individual", "per_participant", 1, 60, 10],
  ["ملاعق", "Spoons", "individual", "per_participant", 1, 60, 10],
  ["غطاء أرضي", "Ground sheet", "group", "per_team", 1, 12, 2],
  ["خيام", "Tents", "group", "per_x_participants", 3, 24, 4],
  ["مسامير تثبيت الخيام", "Tent pegs (set)", "group", "per_team", 1, 12, 2],
  ["مواقد طبخ", "Cooking stoves", "group", "per_team", 1, 10, 2],
  ["أنابيب غاز", "Gas canisters", "group", "per_team", 2, 30, 6],
  ["ملاقط أواني", "Pot grips", "group", "per_team", 1, 10, 2],
  ["قدور طبخ", "Cooking pots", "group", "per_team", 1, 10, 2],
  ["سكين", "Knife", "group", "per_team", 1, 10, 2],
  ["سكين حاد", "Sharp knife", "group", "per_team", 1, 8, 2],
  ["فتاحة معلبات", "Can opener", "group", "per_team", 1, 10, 2],
  ["ملاعق خشبية", "Wooden spoons", "group", "per_team", 1, 12, 2],
  ["مظلة المطبخ", "Kitchen tarp", "group", "per_team", 1, 8, 2],
  ["بوصلة", "Compass", "group", "per_team", 1, 12, 2],
  ["غطاء خريطة", "Map case", "group", "per_team", 1, 10, 2],
  ["أحواض غسيل", "Wash basins", "group", "per_team", 1, 10, 2],
  ["كشافات إضاءة", "Headlamps", "group", "per_team", 2, 24, 4],
  ["حبل جماعي", "Group rope", "group", "per_team", 1, 10, 2],
  ["مجرفة", "Trowel", "group", "per_team", 1, 10, 2],
  ["حقيبة إسعافات أولية", "First aid kit", "group", "per_team", 1, 10, 3],
  ["قداحة شرر", "Spark lighter", "group", "per_team", 1, 12, 2],
  ["خريطة", "Map", "group", "per_team", 1, 15, 3],
  ["أكياس نفايات", "Garbage bags", "consumable", "per_team", 5, 200, 30],
  ["إسفنج", "Sponges", "consumable", "per_team", 2, 60, 10],
  ["مساحة", "Scrubber", "consumable", "per_team", 1, 40, 8],
  ["فيري (سائل غسيل)", "Dish soap", "consumable", "per_team", 1, 30, 6],
];

const ACTIVITIES: [string, string][] = [
  ["نصب الخيام", "تجهيز المخيم والعمل كفريق"],
  ["الطبخ في المخيم", "إعداد وجبة جماعية بأمان"],
  ["المشي الجبلي", "مسار مشي في الطبيعة"],
  ["الملاحة بالبوصلة", "قراءة الخريطة وتحديد الاتجاه"],
  ["تحدي العمل الجماعي", "مهمة تتطلب تعاون الفريق"],
  ["مهمة قيادية", "قيادة الفريق في تحدٍّ محدد"],
  ["حلقة التأمل", "مشاركة الدروس والمشاعر نهاية اليوم"],
  ["ليلة النجوم", "التأمل في السماء ومهارات الملاحة الليلية"],
  ["لا تترك أثرًا", "تنظيف المخيم واحترام البيئة"],
];

const NAMES = [
  "محمد العتيبي", "عبدالرحمن الشهري", "فيصل الدوسري", "تركي الزهراني", "ريان الغامدي", "يوسف المطيري",
  "سارة العنزي", "لمى السبيعي", "ريم الشمري", "هيا القرني", "جود العمري", "دانة البقمي",
];

async function ensureUser(u: (typeof USERS)[number]) {
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  let user = list?.users.find((x) => x.email === u.email);
  if (!user) {
    const password = strongPassword();
    const { data, error } = await db.auth.admin.createUser({ email: u.email, password, email_confirm: true });
    if (error) throw error;
    user = data.user!;
    issued.push({ email: u.email, role: u.role, password });
  } else if (RESET) {
    const password = strongPassword();
    const { error } = await db.auth.admin.updateUserById(user.id, { password });
    if (error) throw error;
    issued.push({ email: u.email, role: u.role, password });
  }
  const { error } = await db.from("profiles").upsert({ id: user.id, full_name: u.full_name, email: u.email, role: u.role, phone: u.phone, active: true });
  if (error) throw error;
  return user.id;
}

async function main() {
  console.log("→ users");
  const ids: Record<string, string> = {};
  for (const u of USERS) ids[u.email] = await ensureUser(u);

  console.log("→ items");
  const { count: itemCount } = await db.from("items").select("*", { count: "exact", head: true });
  if (!itemCount) {
    const { error } = await db.from("items").insert(
      ITEMS.map(([name_ar, name_en, category, rule_type, rule_value, total_stock, low_stock_threshold], i) => ({
        name_ar, name_en, category, rule_type, rule_value, total_stock, low_stock_threshold, sort_order: (i + 1) * 10,
      })),
    );
    if (error) throw error;
  }

  console.log("→ activities");
  const { count: actCount } = await db.from("activities").select("*", { count: "exact", head: true });
  if (!actCount) {
    const { error } = await db.from("activities").insert(ACTIVITIES.map(([name_ar, description], i) => ({ name_ar, description, sort_order: (i + 1) * 10 })));
    if (error) throw error;
  }
  const { data: acts } = await db.from("activities").select("id,name_ar");
  const act = (n: string) => acts!.find((a) => a.name_ar === n)!.id;

  console.log("→ demo course");
  const COURSE = "رحلة القيادة في الطبيعة — تجريبية";
  const { data: existing } = await db.from("courses").select("id").eq("name", COURSE).maybeSingle();
  if (!existing) {
    const today = new Date().toISOString().slice(0, 10);
    const { data: course, error } = await db
      .from("courses")
      .insert({ name: COURSE, group_number: "G-101", start_date: today, days: 3, teams_count: 2, trainer_id: ids["trainer1@example.com"], bus_supervisor_id: ids["bus@example.com"], created_by: ids["admin@example.com"] })
      .select()
      .single();
    if (error) throw error;
    const { error: pErr } = await db.from("participants").insert(
      NAMES.map((full_name, i) => ({
        course_id: course.id, full_name, team: i < 6 ? 1 : 2,
        phone: `05${String(50000000 + i * 1111111).slice(0, 8)}`, email: `participant${i + 1}@example.com`,
      })),
    );
    if (pErr) throw pErr;
    const plan: [number, string][] = [
      [1, "نصب الخيام"], [1, "الطبخ في المخيم"], [1, "حلقة التأمل"],
      [2, "المشي الجبلي"], [2, "الملاحة بالبوصلة"], [2, "تحدي العمل الجماعي"], [2, "ليلة النجوم"],
      [3, "مهمة قيادية"], [3, "لا تترك أثرًا"], [3, "حلقة التأمل"],
    ];
    const { error: plErr } = await db.from("course_day_activities").insert(plan.map(([day, n]) => ({ course_id: course.id, day, activity_id: act(n) })));
    if (plErr) throw plErr;
  }

  console.log("→ participant journey (logistics, consents, FAQ)");
  const { data: demo } = await db.from("courses").select("id,bus_time,coordinator_id").eq("name", COURSE).maybeSingle();
  if (demo) {
    if (!demo.bus_time) {
      const { error: cErr } = await db.from("courses").update({
        bus_time: "06:30", meeting_point: "مواقف البوابة 3 — جامعة الملك سعود، الرياض",
        meeting_map_url: "https://maps.google.com/?q=24.7136,46.6753", emergency_contact: "0500000006",
        packing_list: "• حذاء مشي مغلق\n• ملابس تكفي 3 أيام\n• جاكيت للمساء\n• قبعة وواقي شمس\n• أدويتك الشخصية\n• شاحن متنقل",
        camp_rules: "الالتزام بتعليمات المدرب، عدم الابتعاد عن الفريق، الحفاظ على نظافة المكان (لا تترك أثرًا)، احترام أوقات النوم.",
        family_updates: true, journey_enabled: true, coordinator_id: ids["coordinator@example.com"],
      }).eq("id", demo.id);
      if (cErr) throw cErr;
      const { data: ps } = await db.from("participants").select("id,full_name").eq("course_id", demo.id).order("full_name");
      for (const [i, p] of (ps ?? []).entries()) {
        const { error: uErr } = await db.from("participants").update({
          consent_whatsapp: true, consent_calls: true, consent_family: i % 2 === 0,
          guardian_name: "ولي أمر " + p.full_name.split(" ")[0], guardian_phone: `05${String(60000000 + i * 1111111).slice(0, 8)}`,
        }).eq("id", p.id);
        if (uErr) throw uErr;
      }
    }
    const { count: faqCount } = await db.from("course_faqs").select("*", { count: "exact", head: true });
    if (!faqCount) {
      const { error: fErr } = await db.from("course_faqs").insert([
        ...FAQS.map(([, category, question, answer], i) => ({ course_id: null, category, question, answer, sort_order: i })),
        { course_id: demo.id, category: "dates", question: "متى يطلع الباص؟", answer: "الباص يطلع الساعة 6:30 صباحًا من مواقف البوابة 3 بجامعة الملك سعود. تواجد قبلها بربع ساعة.", sort_order: 0 },
      ]);
      if (fErr) throw fErr;
    }
  }

  console.log("\n✓ Done. Demo accounts:");
  for (const u of USERS) console.log(`  ${u.role.padEnd(15)} ${u.email}`);
  if (issued.length) {
    const lines = [
      "Outward Bound KSA — demo account passwords",
      `Project: ${url}`,
      `Generated: ${new Date().toISOString()}`,
      "Keep this file private. Delete it once the passwords are stored safely.",
      "",
      ...issued.map((i) => `${i.role.padEnd(15)} ${i.email.padEnd(24)} ${i.password}`),
      "",
    ];
    // Append, so issuing one new account never wipes the passwords issued earlier.
    appendFileSync(CRED_FILE, lines.join("\n"), { mode: 0o600 });
    console.log(`\n🔐 ${issued.length} new password(s) written to ${CRED_FILE} (git-ignored, not printed).`);
  } else {
    console.log("\nPasswords unchanged. Run with RESET_DEMO_PASSWORDS=1 to issue new ones.");
  }
}

main().catch((e) => {
  console.error("✗ Seed failed:", e.message ?? e);
  process.exit(1);
});
