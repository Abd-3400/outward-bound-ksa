# أوتوورد باوند السعودية — منصة المعدات والتقييم
**Outward Bound KSA: camp equipment & participant evaluation**

A mobile-first Arabic (RTL) web app that works offline. Built with Next.js, Supabase and Vercel.

- Equipment orders move through four steps: issue → receive → return → verify. Each step takes an on-screen signature, can attach photos of damaged or lost items, and is written to an audit log.
- Daily team evaluations take about 2 minutes: ratings start at 3, you can copy yesterday's ratings, notes can be dictated by voice, and low ratings raise an alert for the trainer.
- AI drafts each participant's final report. The trainer edits and approves it, then the participant receives a certificate-style page via WhatsApp.
- Admin dashboard, stock page with low-stock warnings, and per-course reports you can export to PDF.

> Architecture and design notes: [`docs/PLAN.md`](docs/PLAN.md)

---

## 1. Set up Supabase (about 5 minutes)

1. Create a free project at <https://supabase.com>.
2. Open **SQL Editor → New query**, paste the whole of `supabase/migrations/0001_schema.sql`, and click **Run**.
3. Open **Project Settings → API** and copy three values:
   - Project URL
   - `anon` public key
   - `service_role` secret key (keep this one private)
4. *(Recommended)* Under **Authentication → Providers → Email**, turn **off** “Allow new users to sign up”. Admins create every account from inside the app.

## 2. Run it on your computer

You need Node.js 20 or newer.

```bash
npm install
cp .env.example .env.local      # then fill in the values (see below)
npm run seed                    # demo users, items, activities and one course
npm run dev                     # open http://localhost:3000
```

### Environment variables (`.env.local`)

| Variable | What it is |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase `service_role` key. Server only; used for creating users and by the seed script |
| `AI_API_KEY` | Anthropic API key from <https://console.anthropic.com>, used for report drafts |
| `AI_MODEL` | Optional. Defaults to `claude-opus-5-5` |
| `NEXT_PUBLIC_SITE_URL` | Your public URL, e.g. `https://ob-ksa.vercel.app` |

### Demo logins (after `npm run seed`)

Each account gets its own strong random password. `npm run seed` writes them to **`demo-credentials.local.txt`**, a git-ignored file it does not print. Store them somewhere safe, then delete the file. To issue new passwords for existing demo accounts, run `RESET_DEMO_PASSWORDS=1 npm run seed`.

| Role | Email |
|---|---|
| Admin (مدير) | admin@example.com |
| Warehouse manager (مسؤول المستودع) | warehouse@example.com |
| Trainer 1 (has the demo course) | trainer1@example.com |
| Trainer 2 | trainer2@example.com |
| Bus supervisor (مشرف الباص) | bus@example.com |

The demo course starts **today**. It runs 3 days with 2 teams of 6 participants, and its activities are already planned.

**Before real use**, delete the demo accounts and create real staff accounts (**المزيد → المستخدمون**).

## 3. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. At <https://vercel.com/new>, import the repository. The Next.js defaults are correct.
3. Under **Environment Variables**, add the same six variables as above. Set `NEXT_PUBLIC_SITE_URL` to your Vercel URL.
4. Click **Deploy**.
5. In Supabase, open **Authentication → URL Configuration** and set **Site URL** to your Vercel URL.

To install it on a phone, open the site and choose **Add to Home Screen** (Safari) or **Install app** (Chrome).

## 4. Add your logo

Put the official logo at **`public/logo.png`** (a transparent PNG works best) and redeploy. Until then the app shows an “Outward Bound KSA” placeholder with the compass rose.

## 5. Brand colors

All colors are CSS variables in **`src/styles/theme.css`**; edit that one file to change them. They are taken from outwardboundksa.com: primary blue `#054B70`, dark `#032B40`, green `#5FAB46`, yellow `#E3BC04`, grey `#516069` / `#DDE1DF`. The fonts are Almarai (Arabic) and Poppins (English), the same as the website, bundled with the app so they also work offline. The compass emblem in `public/brand/` comes from the site's logo.

---

## How offline works (for trainers)

- **Sign in once with internet** on each phone, then open your course and your team's evaluation page while you still have signal. From then on those pages open with no coverage.
- Anything saved offline is kept on the phone. The header shows **“دون اتصال · N”**, where N is the number of changes waiting.
- When the connection returns, changes sync by themselves. You can also tap the badge to sync now.
- These need internet: AI report drafts, creating users, and the first sign-in.

## Exporting PDFs

On the course report (**التقارير → عرض**) or a participant's report page, tap **تصدير PDF / طباعة**, then choose **Save as PDF**. The pages have their own print layout.

## Roles at a glance

| | Admin | Warehouse | Trainer | Bus supervisor |
|---|---|---|---|---|
| Users, activities, courses | ✓ | | | |
| Items & quantity rules, stock | ✓ | ✓ | | |
| Issue / verify equipment | ✓ | ✓ | | |
| Receive / return equipment | ✓ | | own courses | |
| Daily evaluation, final reports | ✓ | | own courses | |
| First impressions | ✓ | | own courses | own courses |
| Dashboard & course reports | ✓ | | | |

The database enforces these rules itself through Row Level Security and workflow triggers. Hiding a button is not the only protection.

## Project layout

```
supabase/migrations/0001_schema.sql   tables, security rules, triggers, public-report function
scripts/seed.ts                        demo data (npm run seed)
src/styles/theme.css                   brand colors
src/lib/offline.ts                     offline cache + sync queue
src/app/(app)/…                        app screens
src/app/r/[token]/                     participant's public report (certificate)
src/app/api/ai-report/                 AI report drafting (server)
src/app/api/admin/users/               create users / reset passwords (server)
public/sw.js                           service worker (offline)
```

## Useful commands

```bash
npm run dev        # local development
npm run build      # production build
npm run typecheck  # TypeScript check
npm run seed       # (re)seed demo data; safe to run again
```
