# PRD: CalGym — Open-Source Calorie & Gym Tracker PWA (V1)

## 1. Objective
**CalGym** is an **open-source (MIT-licensed)**, mobile-first, installable Progressive Web App (PWA) that combines **AI-assisted calorie/macro tracking** and **gym workout tracking** in one application. Users can pin it to their iOS or Android home screen ("Add to Home Screen" / "Install App") and use it like a native app.

### Architecture Overview (Single Next.js App)
- **Unified Next.js (App Router) App:** Frontend UI (React, TypeScript, Tailwind CSS, `shadcn/ui`, React Hook Form, Zod, Recharts, `lucide-react`) + Server Components + Next.js Route Handlers (`src/app/api/...`) deployed on **Vercel**.
- **AI Provider Module (`src/lib/ai/provider.ts`):** Wraps OpenAI-compatible `/v1/chat/completions` (base64 image) behind one swappable module (`AI_API_BASE_URL`, `AI_API_KEY`, `AI_VISION_MODEL`, default `Haiku-5.5` for comparison against `Sonnet-5.5` and `GPT-4o`). Image input support on Copilotku is **unverified** until tested with real food photos.
- **Database & Auth (`supabase/`):** Supabase PostgreSQL + Auth (`@supabase/supabase-js` + `@supabase/ssr`) + Row-Level Security (RLS), signup triggers, and server-side quota enforcement using `SUPABASE_SERVICE_ROLE_KEY`.

---

## 2. Confirmed Decisions & Scope
1. **Open Source:** MIT `LICENSE`, complete `README.md` setup/deploy guide, `.env.example`, `.gitignore`.
2. **Single Next.js App:** No `apps/web/` or `apps/api/` split—everything lives in one Next.js App Router project (`src/app/`, `src/app/api/`, `public/`).
3. **Auth & Database:** Supabase (`@supabase/supabase-js` + `@supabase/ssr`) with PostgreSQL + Row-Level Security (RLS). Meal photos are **not** stored—discarded immediately after AI analysis.
4. **External AI Provider:** Any **OpenAI-compatible Vision API** (`/v1/chat/completions` with base64 image) wrapped in `src/lib/ai/provider.ts` using `AI_API_BASE_URL`, `AI_API_KEY`, `AI_VISION_MODEL` (default `Haiku-5.5`).
5. **Authentication:** Mandatory login via **Email + Password** (with **mandatory email confirmation**, explicitly checked via `user.email_confirmed_at`) and **Google OAuth**, with an auto-created `profiles` row via Postgres trigger on signup.
6. **PWA Scope (V1):** `src/app/manifest.ts` + iOS/Android home-screen meta tags & icons first. Service worker (`Serwist`) is postponed until offline features are needed. Internet is required for logging and AI scanning (shows a clear offline banner when disconnected).
7. **AI Guardrails:** Users **always review/edit** AI nutrition estimates before saving; **10 scans per user per day** (`AI_DAILY_USER_LIMIT=10`) + optional global daily cap (`AI_DAILY_GLOBAL_LIMIT`) enforced via **reserve-first, refund-on-failure** atomic Postgres RPCs using `SUPABASE_SERVICE_ROLE_KEY` (server-only) in the user's local timezone.
8. **Language & Units:** English UI; toggleable `kg` / `lbs` weight units (paired with `km` / `mi` for cardio distance). Full-precision values are stored canonically in `kg` / `km` and rounded to **1 decimal place** for display only (no drift when re-saving unedited sets); `kcal` energy units.
9. **Timezone & Date Consistency:** User's IANA `timezone` is stored in `profiles` (auto-detected on onboarding/login). All "Today" dashboard queries, `log_date`, `scan_date`, and `workout_sessions` day boundaries use the user's local timezone—never server UTC.
10. **Calorie Budget Rule:** Daily `kcal` intake target **stays fixed**—gym/cardio workouts do not add calories back to the food budget.
11. **Exercise Catalog:** Seeded first with **Name + Muscle Group + Equipment + Tracking Type (`strength` | `cardio`) + nullable `image_url` (`null` initially)**. Static assets in `public/exercises/` will be added in a later step (license-checked if using `free-exercise-db`; **no generated SVG illustrations**).
12. **Hosting:** **Vercel** (app) and **Supabase** (database).

---

## 3. Core Capabilities & User Stories

### A. Authentication & Onboarding (`/login`, `/signup`, `/verify-email`, `/onboarding`)
- Mandatory sign-in gate via Next.js middleware + `@supabase/ssr`; unauthenticated users are redirected to `/login`, and users without `email_confirmed_at` are redirected to `/verify-email`.
- **Email + Password** signup sends a mandatory confirmation email before the user can access the app.
- **Google OAuth** sign-in supported.
- Postgres trigger on `auth.users` insert automatically creates a default `profiles` row so OAuth and email signups never hit missing-profile errors.
- First-time onboarding sets:
  - Preferred unit system (`kg` + `km`, or `lbs` + `mi`)
  - Auto-detected IANA `timezone` (e.g., `Asia/Jakarta`)
  - Daily fixed `kcal` target and macro targets (Protein / Carbs / Fat)
  - Default rest timer duration

### B. Unified Today Dashboard (`/`)
- **Calorie & Macro Summary:** Consumed vs. fixed daily `kcal` target, remaining `kcal`, and macro progress bars (Protein, Carbs, Fat) for the user's local "Today".
- **Workout Summary:** Today's completed or active workout (filtered by local day boundaries), total strength sets/volume (`kg` or `lbs`), and cardio duration/distance (`km` or `mi`).
- **Quick Actions:** **Snap Meal Photo (AI)**, **+ Log Food**, **+ Start Workout**, and **Log Body Weight**.

### C. Calorie & Macro Tracker (`/calories`)
- **AI Meal Photo Logger (`AI_DAILY_USER_LIMIT=10` + `AI_DAILY_GLOBAL_LIMIT`):**
  - Capture photo from phone camera or pick from gallery; client compresses & converts supported images (including iPhone HEIC fallback/error handling) to JPEG/WebP under **2 MB** before upload.
  - Route Handler `POST /api/ai/analyze-meal` verifies auth + `email_confirmed_at`, enforces **2 MB** max payload and **15s** timeout, **reserves** 1 scan atomically via `increment_ai_scan_if_under_limit` (using `SUPABASE_SERVICE_ROLE_KEY`, in user's local timezone, `< AI_DAILY_USER_LIMIT`, plus optional global cap), calls `src/lib/ai/provider.ts`, and discards the image immediately.
  - Route Handler `GET /api/ai/quota` returns the user's remaining daily scans (e.g., `7/10 scans left today`).
  - If the AI API times out, rejects image input, or returns a non-food/invalid response, `/api/ai/analyze-meal` calls `decrement_ai_scan` so failed attempts do not burn quota.
  - **Mandatory Review/Edit Screen:** Built with React Hook Form + Zod + `shadcn/ui` Dialog/Form; user inspects and adjusts detected food items, serving sizes, `kcal`, and macros before saving to Breakfast, Lunch, Dinner, or Snacks.
- **Manual & Saved Food Logging:**
  - Quick-add raw `kcal` + macros, create custom saved foods, or re-log saved meals.
  - Copy meals from yesterday.

### D. Gym & Workout Tracker (`/gym`)
- **Pre-Built Exercise Library (Seeded in DB):**
  - Each exercise includes **Name, Muscle Group, Equipment, Tracking Type (`strength` | `cardio`), and nullable `image_url`** (`null` in V1 initial seed; static images in `public/exercises/` added later).
  - Covers *Chest, Back, Shoulders, Biceps, Triceps, Legs, Core, and Cardio* (e.g., *Tricep Pushdown, Overhead Cable Extension, Bench Press, Incline Dumbbell Press, Lat Pulldown, Seated Cable Row, Barbell Squat, Leg Press, Romanian Deadlift, Lateral Raise, Hammer Curl, Treadmill Run, Stationary Bike, Rowing Machine*).
- **Manual Custom Exercises:** Users can create custom strength or cardio exercises (`is_custom = true`).
- **Workout Templates:** Create reusable routines (*Push / Pull / Legs*, *Upper / Lower*, etc.).
- **Live Workout Logger:**
  - **Strength exercises:** Log **Weight × Reps** per set in `kg` or `lbs` (full-precision `weight_kg` stored; only recalculated if the user edits the weight field), mark sets complete, add/remove sets, view **Last Session** inline, and use the built-in **Rest Timer**.
  - **Cardio exercises:** Log **Duration (min)** and **Distance (`km` / `mi`)**.
  - Auto-calculates **Estimated 1RM** (Epley formula) and **Total Session Volume** for strength sets.

### E. Progress & History (`/history`)
- Unified daily timeline showing `kcal`/macros alongside completed strength & cardio workouts (grouped by user's local date).
- Charts (lazy-loaded on `/history` via `next/dynamic` with `ssr: false` to keep mobile initial bundle small):
  - 7-day / 30-day **Calorie Intake vs. Fixed Target (`kcal`)**
  - **Body Weight Trend** (`kg` or `lbs`, 1-decimal display)
  - **Strength Exercise Progression** (Max Weight, Est. 1RM, Total Volume) + **PR badges** (V1 PRs apply to strength exercises only)

### F. Settings & PWA (`/settings`)
- Toggle unit system (`kg` / `km` ↔ `lbs` / `mi`) — displays exact 1-decimal conversions (e.g., `100 lbs` → `45.4 kg`).
- Update fixed daily `kcal` & macro targets, rest timer duration, timezone, and theme (Dark / Light / System).
- Sign out / account info.

---

## 4. Confirmed Tech Stack

| Layer | Choice | Notes |
|---|---|---|
| **Framework** | **Next.js (App Router)**, React, TypeScript | Server Components + Client Components, strict TypeScript. |
| **Styling & Components** | **Tailwind CSS** + **shadcn/ui** | Copy in only the needed `shadcn/ui` primitives (forms, dialogs, tabs, buttons, inputs, cards). |
| **Auth & Database** | **Supabase** (`@supabase/supabase-js` + `@supabase/ssr`) | Auth (Email+Password w/ confirmation, Google OAuth), PostgreSQL, RLS, atomic RPCs. |
| **Backend Endpoints** | **Next.js Route Handlers** (`src/app/api/...`) | `/api/ai/analyze-meal` and `/api/ai/quota` (keeps `AI_API_KEY` and `SUPABASE_SERVICE_ROLE_KEY` server-only). |
| **AI Provider** | **`src/lib/ai/provider.ts`** | OpenAI-compatible `/v1/chat/completions` (base64 image), swappable via env vars. |
| **Validation** | **Zod** | Form schemas, API payloads, and structured AI vision JSON responses. |
| **Forms** | **React Hook Form** (`@hookform/resolvers/zod`) | Integrates with `shadcn/ui` `<Form>` and Zod schemas. |
| **Data Fetching** | **Server Components** (+ Server Actions) | Start with Server Components; TanStack Query optional later if needed. |
| **Charts** | **Recharts** (lazy-loaded on `/history`) | `next/dynamic` (`ssr: false`) for calorie, weight, and 1RM charts. |
| **Icons** | **lucide-react** | Crisp icons for bottom nav, workouts, nutrition, and camera actions. |
| **PWA** | **`src/app/manifest.ts`** first | Home-screen installability + iOS meta tags; **Serwist** service worker postponed until offline features are needed. |
| **Hosting** | **Vercel** (app) + **Supabase** (database) | HTTPS out of the box for PWA install & mobile camera. |
| **Testing** | **Vitest** (logic), **Playwright** (later) | Vitest for unit conversion, 1RM, and date/timezone logic; Playwright once core flows stabilize. |

### Required Environment Variables (`.env.example`)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` *(server-only, NEVER `NEXT_PUBLIC_`)*
- `AI_API_BASE_URL`
- `AI_API_KEY` *(server-only)*
- `AI_VISION_MODEL=Haiku-5.5`
- `AI_DAILY_USER_LIMIT=10`
- `AI_DAILY_GLOBAL_LIMIT=`

---

## 5. High-Level Database Schema & RLS (Supabase PostgreSQL)

All user-owned tables enforce **Row-Level Security (RLS)** (`auth.uid() = user_id`). Weights and distances are stored at full precision in `kg` and `km`, rounded to **1 decimal place** for display only.

- `profiles`: `{ id (uuid, FK auth.users), email, weight_unit ('kg'|'lbs'), timezone, calorie_target_kcal, protein_target_g, carbs_target_g, fat_target_g, default_rest_sec, theme, onboarding_completed, created_at }`
- `ai_scan_usage`: `{ id, user_id, scan_date ('YYYY-MM-DD' in user tz), scan_count, updated_at }` *(updated via atomic Postgres RPCs `increment_ai_scan_if_under_limit` and `decrement_ai_scan` using `SUPABASE_SERVICE_ROLE_KEY`)*
- `food_logs`: `{ id, user_id, log_date, meal_type ('breakfast'|'lunch'|'dinner'|'snack'), name, servings, calories_kcal, protein_g, carbs_g, fat_g, source ('manual'|'ai_photo'|'saved'), created_at }`
- `saved_foods`: `{ id, user_id, name, serving_label, calories_kcal, protein_g, carbs_g, fat_g, created_at }`
- `exercises`: `{ id, user_id (nullable for global seeded exercises), name, muscle_group, equipment, tracking_type ('strength'|'cardio'), image_url (nullable), is_custom, created_at }`
  - *RLS:* `SELECT` allowed when `user_id IS NULL OR auth.uid() = user_id`; `INSERT/UPDATE/DELETE` allowed only when `auth.uid() = user_id AND is_custom = true`.
- `workout_templates`: `{ id, user_id, name, created_at }`
- `workout_template_exercises`: `{ id, user_id, template_id, exercise_id, sort_order, target_sets, target_reps, rest_sec }`
- `workout_sessions`: `{ id, user_id, template_id?, name, started_at, ended_at?, notes? }`
- `workout_sets`: `{ id, session_id, user_id, exercise_id, set_number, weight_kg?, reps?, duration_min?, distance_km?, completed, is_pr, created_at }`
  - *CHECK constraint:* `(weight_kg >= 0 AND reps > 0)` for strength sets, OR `(duration_min > 0 OR distance_km > 0)` for cardio sets.
- `body_metrics`: `{ id, user_id, log_date, weight_kg, body_fat_pct?, created_at }`

---

## 6. Project Structure (Single Next.js App)

```text
CalGym/
├── LICENSE                         # MIT License
├── README.md                       # Open-source setup, Supabase migration & Vercel deploy guide
├── .env.example                    # Documented env vars (no secrets)
├── .gitignore                      # Ignores .env*, node_modules, .next
├── PRD/
│   └── prd.md                      # This PRD
├── public/
│   ├── icons/                      # PWA icons (192x192, 512x512, maskable, apple-touch-icon)
│   └── exercises/                  # Static exercise images added in a later step (no SVGs)
├── src/
│   ├── app/
│   │   ├── (auth)/                 # /login, /signup, /verify-email, /onboarding
│   │   ├── (app)/                  # Authenticated shell with mobile bottom nav
│   │   │   ├── page.tsx            # Today Dashboard (Server Component)
│   │   │   ├── calories/           # Food logs & AI photo logger (10/day)
│   │   │   ├── gym/                # Exercise library, templates, live workout
│   │   │   ├── history/            # Timeline, lazy-loaded Recharts, strength PRs
│   │   │   └── settings/           # Units (kg/km <-> lbs/mi), fixed kcal targets, account
│   │   ├── api/
│   │   │   └── ai/
│   │   │       ├── analyze-meal/   # POST: Vision AI analysis + reserve/refund quota
│   │   │       └── quota/          # GET: Remaining daily scans
│   │   └── manifest.ts             # Next.js PWA Web App Manifest
│   ├── components/
│   │   ├── ui/                     # Copied shadcn/ui components (form, dialog, tabs, etc.)
│   │   └── ...                     # App components (bottom nav, offline banner, rest timer)
│   ├── lib/
│   │   ├── ai/
│   │   │   └── provider.ts         # Swappable OpenAI-compatible Vision API module
│   │   ├── supabase/               # Browser, server, admin (service-role) clients + middleware
│   │   ├── units.ts                # kg <-> lbs & km <-> mi conversion (1-decimal display) + kcal
│   │   ├── dates.ts                # User-timezone local date & day-boundary helpers
│   │   ├── fitness.ts              # 1RM (Epley), volume, strength PR detection
│   │   └── schemas.ts              # Zod schemas (React Hook Form & AI meal response)
│   └── data/
│       └── seed-exercises.ts       # Pre-built strength & cardio library (image_url: null)
├── supabase/
│   └── migrations/                 # SQL schema, constraints, signup trigger, scan RPCs, RLS, seed
├── tests/                          # Vitest unit tests (units, 1RM, dates, schemas)
├── next.config.ts
└── package.json
```

---

## 7. Commands (Planned)

```bash
npm install
npm run dev          # Local dev server
npm run build        # Production build + typecheck
npm run start        # Run production build locally
npm test             # Vitest unit tests (conversions, 1RM, dates)
npm run lint         # ESLint check
```

---

## 8. Boundaries
- **Always:** Require authenticated user session + `email_confirmed_at` for all app/API routes; enforce Supabase RLS on every table; use **reserve-first, refund-on-failure** atomic Postgres RPCs (`SUPABASE_SERVICE_ROLE_KEY`) + user local timezone for `AI_DAILY_USER_LIMIT=10` and `AI_DAILY_GLOBAL_LIMIT`; discard meal photos immediately after AI analysis; require user review/edit before saving AI estimates; keep daily `kcal` target fixed regardless of workouts; store full-precision `kg`/`km` and round to 1 decimal place for display only; keep `exercises.image_url` nullable and use only license-checked static assets (no generated SVGs).
- **Ask first:** Modifying DB schema after initial migration, changing license, or adding external asset datasets.
- **Never:** Commit `.env*` files or expose `AI_API_KEY` or `SUPABASE_SERVICE_ROLE_KEY` to the browser; assume Copilotku supports image input without confirmation; persist meal photos in storage; auto-save AI meal estimates without user confirmation; use server UTC as the user's "Today".
