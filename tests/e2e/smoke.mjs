// Smoke test of the live (or local) site in a real browser.
// Opens every screen the account can see, on a desktop and on a phone, and fails on page errors,
// failed database requests or a tab bar that does not fit the screen.
//
//   E2E_URL=https://outward-bound-ksa.vercel.app E2E_EMAIL=… E2E_PASSWORD=… npm run test:e2e
//
// Credentials come from the environment only — never commit them.
// Needs Playwright: `npx playwright install chromium` once (or use a machine that has it).
import { createRequire } from "node:module";
const { chromium, devices } = createRequire(import.meta.url)("playwright");

const BASE = process.env.E2E_URL || "http://localhost:3000";
const EMAIL = process.env.E2E_EMAIL, PASSWORD = process.env.E2E_PASSWORD;
if (!EMAIL || !PASSWORD) { console.error("Set E2E_EMAIL and E2E_PASSWORD"); process.exit(2); }

const problems = [];
async function login(page) {
  await page.goto(BASE + "/login");
  await page.fill("input[type=email]", EMAIL);
  await page.fill("input[type=password]", PASSWORD);
  await page.click("form button.btn-primary");
  await page.waitForURL((u) => !u.toString().includes("/login"), { timeout: 30000 });
  await page.waitForTimeout(2500);
}
function watch(page, tag) {
  page.on("pageerror", (e) => problems.push(`${tag} ${page.url()} — page error: ${e.message}`));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("supabase.co/rest")) problems.push(`${tag} ${page.url()} — ${r.status()} ${r.url().split("?")[0].split("/").pop()}`);
  });
}

const browser = await chromium.launch();
try {
  // desktop: walk the side menu
  const desk = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  watch(desk, "[desktop]");
  await login(desk);
  const links = await desk.$$eval('aside nav a[href^="/"]', (as) => [...new Set(as.map((a) => a.getAttribute("href")))]);
  if (!links.length) problems.push("[desktop] side menu is empty");
  for (const href of links) {
    const r = await desk.goto(BASE + href);
    if (!r || r.status() >= 400) problems.push(`[desktop] ${href} — HTTP ${r?.status()}`);
    await desk.waitForTimeout(1800);
    if (await desk.locator("text=حدث خطأ غير متوقع").count()) problems.push(`[desktop] ${href} — error screen`);
  }
  console.log(`desktop: ${links.length} screens`);

  // phone: tab bar fits, menu opens and scrolls to sign-out
  const ctx = await browser.newContext({ ...devices["iPhone 13"] });
  const phone = await ctx.newPage();
  watch(phone, "[phone]");
  await login(phone);
  const width = await phone.evaluate(() => innerWidth);
  const tabs = await phone.$$eval("nav.fixed a, nav.fixed button", (els) => els.map((e) => { const b = e.getBoundingClientRect(); return { t: e.textContent.trim(), l: b.left, r: b.right }; }));
  for (const t of tabs) if (t.l < -1 || t.r > width + 1) problems.push(`[phone] tab "${t.t}" is off screen`);
  await phone.click("nav.fixed button");
  const out = phone.locator('[role=dialog] button', { hasText: "تسجيل الخروج" });
  if (!(await out.isVisible())) problems.push("[phone] menu: sign-out not reachable");
  console.log(`phone: ${tabs.length} tabs`);
} finally {
  await browser.close();
}
if (problems.length) { console.error("✗ " + problems.length + " problem(s)\n" + problems.join("\n")); process.exit(1); }
console.log("✓ smoke test passed");
