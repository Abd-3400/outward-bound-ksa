# أوتوورد باوند السعودية — منصة المعدات والتقييم
**Outward Bound KSA: camp equipment & participant evaluation**

A mobile-first Arabic (RTL) web app that works offline. Built with Next.js, Supabase and Vercel.

- Equipment orders move through four steps: issue → receive → return → verify. Each step takes an on-screen signature, can attach photos of damaged or lost items, and is written to an audit log.
- Daily team evaluations take about 2 minutes: ratings start at 3, you can copy yesterday's ratings, notes can be dictated by voice, and low ratings raise an alert for the trainer.
- AI drafts each participant's final report. The trainer edits and approves it, then the participant receives a certificate-style page via WhatsApp.
- Admin dashboard, stock page with low-stock warnings, and per-course reports you can export to PDF.

> This repository also holds a separate app, **رَيّة** (agritourism planner for Taif farms), in [`rayyah/`](rayyah/README.md). It has its own dependencies and deploys as its own Vercel project.
>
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

## Participant Journey (رحلة المشارك)

Automatic WhatsApp messages, fallback calls, staff follow-up, tasks, notifications and reports, from invitation to feedback.
It ships in **Simulation mode** (ON by default): nothing is sent to anyone. Every message and call is written to the
participant's conversation in the app, and you can play the participant's side in **المحاكي** (`/journey/simulator`).

### The 10 stages
1. Registered → 2. Invitation (سأحضر ✅ / أعتذر ❌ / عندي استفسار ❓) → 3. Confirmed / Declined (reason asked with quick replies) / No response →
4. Reminder 1 (default 3 days before: bus time, meeting point + map, packing list, rules, emergency contact) →
5. Reminder 2 (1 day before, "مؤكد حضوري") → 6. Fallback call after `fallback_hours` (48h) with no reply; wants a person or 2 failed attempts → staff task →
7. Departure: the bus supervisor marks حاضر/غائب on the bus page; no-shows are flagged → 8. During camp: no messages, optional daily family update →
9. Approved report link sent after the camp → 10. Feedback survey (5 questions, 1–5 stars + comment) `feedback_days_after` days after the camp, public page `/f/<token>`.

Questions sent as free text are answered by the AI assistant **only from the FAQ** (`/admin/faq`, general + per course).
Medical, cancellation, complaints, or anything it is unsure of → the participant is marked "needs a person", a task is created and staff are notified.
"إيقاف" opts a participant out of all automatic messages; "تفعيل" opts back in. No message is ever sent without the participant's WhatsApp consent.

### Database
Run in Supabase → SQL Editor, **in this order and each one separately**: `0001_schema.sql` (if new), `0002_coordinator_role.sql`, `0003_journey.sql`.

### Scheduler (required)
The engine runs from `POST /api/journey/tick` with `Authorization: Bearer <CRON_SECRET>`. Vercel Hobby cron only runs daily, so use Supabase:
```sql
create extension if not exists pg_cron; create extension if not exists pg_net;
select vault.create_secret('<CRON_SECRET>', 'journey_cron_secret');
select cron.schedule('journey-tick', '*/10 * * * *', $$
  select net.http_post(url := 'https://<your-domain>/api/journey/tick',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' ||
      (select decrypted_secret from vault.decrypted_secrets where name='journey_cron_secret')), body := '{}'::jsonb) $$);
```
The tick also sends the 8 AM (Asia/Riyadh) daily summary. Quiet hours (default 22:00–08:00 Riyadh) delay automatic messages.

### Environment variables
| Variable | Needed for |
|---|---|
| `CRON_SECRET` | scheduler (long random string) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | phone push notifications (`npx web-push generate-vapid-keys`) |
| `AI_API_KEY` (+ optional `AI_MODEL`) | the WhatsApp Q&A assistant and AI reports |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional email notifications (also switch on "email" in إعدادات الرحلة) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN` | real WhatsApp |
| `VOICE_AGENT_URL`, `VOICE_AGENT_KEY`, `VOICE_WEBHOOK_SECRET` | real calls |

### Going live with WhatsApp (Meta Cloud API)
1. In **Meta Business Suite** verify your business, then at developers.facebook.com create an app of type **Business** and add **WhatsApp**.
2. Add and verify the official phone number (it must not be active in the WhatsApp app). Note the **Phone number ID**.
3. Create a **System User** (Business settings → Users → System users) with `whatsapp_business_messaging` + `whatsapp_business_management`, and generate a permanent token → `WHATSAPP_TOKEN`.
4. App settings → Basic → **App secret** → `WHATSAPP_APP_SECRET`. Choose any random string → `WHATSAPP_VERIFY_TOKEN`.
5. WhatsApp → Configuration → Webhook: callback URL `https://<your-domain>/api/whatsapp/webhook`, verify token = `WHATSAPP_VERIFY_TOKEN`; subscribe to **messages**.
6. **Templates** (WhatsApp Manager → Message templates, language Arabic, category Utility). Messages that start a conversation
   (outside the 24-hour window) must use an approved template. Create one per kind, with body variables `{{1}}, {{2}}…` in this order,
   then type each template's name in إعدادات الرحلة → "اسم قالب Meta":
   - invitation: name, course, date, bus_time, meeting_point — quick-reply buttons: سأحضر ✅ / أعتذر ❌ / عندي استفسار ❓
   - reminder1: name, course, days_left, date, bus_time, meeting_point, map_link, packing_list, camp_rules, emergency_contact
   - reminder2: name, course, bus_time, meeting_point, map_link — buttons: مؤكد حضوري / أعتذر ❌ / عندي استفسار ❓
   - family_update: name, course, emergency_contact · report_link: name, course, report_link · feedback: name, course, feedback_link
   Approval usually takes minutes to a day. Replies inside the 24-hour window are sent as normal interactive messages.
7. Add the four variables in Vercel, redeploy, then switch **Simulation mode OFF** in إعدادات الرحلة.

### Going live with calls
Calls go through any voice-agent provider that can place an outbound call from an HTTP request (e.g. a hosted Arabic voice agent).
Set `VOICE_AGENT_URL` (the app POSTs `{call_id, to, language: "ar-SA", first_message, instructions, callback_url, metadata, outcomes}`
with `Authorization: Bearer VOICE_AGENT_KEY`). When the call ends, the provider POSTs to `https://<your-domain>/api/voice/webhook` with
`Authorization: Bearer VOICE_WEBHOOK_SECRET` and `{call_id, outcome: confirmed|declined|wants_human|no_answer|failed, summary, transcript}`.
Then switch **voice calls** ON in إعدادات الرحلة (they are OFF by default, and are also simulated while Simulation mode is ON).

### Testing in simulation
Open `/journey/simulator`, pick the course, move the clock (ضبط الساعة) and press "تشغيل المحرك" to run the engine at that moment.
Tap the buttons in the phone view as the participant. "إعادة الدورة للبداية" clears the course's journey data.
Always press "الوقت الحقيقي" when finished.

## Operations Management System (`/ops`)

Projects → programs → courses, departments and roles, task templates, the Task Center, readiness and GO/NO-GO, logistics and assets, safety and incidents, finance, internal operations (initiatives, SOPs, requests, recurring tasks, meetings, decisions), reports (Excel/CSV/PDF), import, notification rules and attachments. An English switch is in the top bar.
- It is the home page (**الرئيسية**) for admins and for anyone given an ops role in *التشغيل → الإعدادات والصلاحيات → المستخدمون*.
- Database: `supabase/migrations/0004` … `0012` (apply in order). Each is safe to re-run. `0009` schedules the daily notification scan with pg_cron (enable the `pg_cron` extension in Supabase first).
- Weather (0012): forecasts come from MET Norway Locationforecast (free, CC BY 4.0, credit shown on the course weather tab). Optional env `WEATHER_USER_AGENT` sets the identifying User-Agent MET Norway requires; a default is used otherwise. Sites need latitude/longitude. Dust and visibility are not in this source; staff are pointed to the NCM site.
- Work rhythm (0013): the journey tick (`/api/journey/tick`) also runs `ops_cycle()` (alerts sync and escalation, collaborator call waves, course-lead reminders, Sunday weekly summary) and sends collaborator WhatsApp messages. Without `WHATSAPP_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` messages are logged in simulation only; real sending also needs approved templates.
- Docs:
  - [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
  - [Database design](docs/DATABASE_DESIGN.md)
  - [Permissions](docs/PERMISSIONS.md)
  - [API](docs/API.md)
  - [Assumptions](docs/ASSUMPTIONS.md)
  - [Feature status](docs/FEATURE_STATUS.md)
  - [Backup & restore](docs/BACKUP_RESTORE.md)
- Tests:
  - `npm test` runs both suites.
  - `npm run test:db` runs a throwaway Postgres 16 with every migration plus the SQL acceptance tests. It needs `postgresql-16` installed locally.
  - `npm run test:unit` runs the unit tests.
  - `E2E_URL=… E2E_EMAIL=… E2E_PASSWORD=… npm run test:e2e` opens every screen of the live site on desktop and phone (needs Playwright). Credentials come from the environment only.

### Guided tour (جولة تعريفية)
- Each role has a voiced tour (`src/lib/tour/tours.ts`). It is offered once after the first login and is always in the menu.
- Narration: `public/tour/<tour>-<step>.mp3`, recorded with ElevenLabs. `src/lib/tour/audio.json` holds a hash of each step's text: if you edit a step, its old recording is skipped and the device's Arabic voice reads it until you regenerate the audio.

## Roles at a glance

| | Admin | Warehouse | Trainer | Bus supervisor | Coordinator |
|---|---|---|---|---|---|
| Users, activities, courses | ✓ | | | | |
| Items & quantity rules, stock | ✓ | ✓ | | | |
| Issue / verify equipment | ✓ | ✓ | | | |
| Receive / return equipment | ✓ | | own courses | | |
| Daily evaluation, final reports | ✓ | | own courses | | |
| First impressions, bus attendance | ✓ | | own courses | own courses | attendance |
| Participant journey, tasks, simulator | ✓ | | | | ✓ |
| Journey settings, templates, FAQ | ✓ | | | | |
| Reports (PDF / Excel) | all | | own course equipment/evaluation | | journey, attendance, comms, feedback |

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
