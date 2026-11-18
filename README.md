# CalGym: Open-Source Calorie & Gym Tracker PWA (V1)

CalGym is an MIT-licensed, mobile-first Progressive Web App (PWA) built with Next.js 16 (App Router), React 19, TypeScript, Zod 4, Tailwind CSS, and Supabase. It combines AI-assisted meal photo calorie/macro tracking and gym workout tracking (strength and cardio) in one unified logbook.

## Core Capabilities

- **Mandatory Authentication & Onboarding:** Email + Password (with mandatory email confirmation checked via `user.email_confirmed_at`) and Google OAuth via `@supabase/ssr`, plus a Postgres trigger that automatically creates a `profiles` row on signup.
- **Fixed Daily Calorie Budget:** Daily `kcal` and macro targets (`Protein`, `Carbs`, `Fat`) stay fixed. Gym and cardio workouts are tracked alongside nutrition without adding calories back to the food budget.
- **AI Meal Photo Scanner (10/Day Quota):**
  - Compresses phone camera or gallery photos client-side to JPEG under 2 MB (with explicit iPhone HEIC guidance).
  - Server Route Handler `POST /api/ai/analyze-meal` enforces a 2 MB limit, 25s timeout, and atomic **reserve-first, refund-on-failure** daily quota (`increment_ai_scan_if_under_limit` and `decrement_ai_scan` RPCs via `SUPABASE_SERVICE_ROLE_KEY`).
  - Meal photos are discarded immediately after AI Vision analysis and are never stored.
  - **Mandatory Review/Edit Screen:** Users always inspect and adjust detected food items, serving sizes, `kcal`, and macros before saving to Breakfast, Lunch, Dinner, or Snacks.
- **Gym & Workout Tracker:**
  - Pre-seeded strength and cardio catalog (`Chest`, `Back`, `Shoulders`, `Biceps`, `Triceps`, `Legs`, `Core`, `Cardio`) with `image_url: null` plus private user-created custom exercises (`is_custom = true`).
  - Reusable workout routine templates (*Push Day*, *Pull Day*, *Legs & Cardio Conditioning*, or custom splits).
  - Live Workout Logger with full-precision canonical `kg` and `km` storage (rounded to 1 decimal place for display only so unedited sets never drift), inline **Last Session** reference, Epley 1RM, total strength volume, and a built-in **Rest Timer** with pause/resume/+15s/-15s controls.
- **Progress & History:**
  - Unified daily timeline grouped by the user's local IANA timezone (`profiles.timezone`), never server UTC.
  - Lazy-loaded Recharts (`next/dynamic`, `ssr: false`) for 7-day / 30-day Calorie Intake vs. Fixed Target, Body Weight Trend, and Strength Exercise Progression + strength-only PR badges.

## Quick Start (Local Development)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   Fill in your Supabase and OpenAI-compatible Vision API credentials:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` *(Server-only, never prefix with `NEXT_PUBLIC_`)*
   - `AI_API_BASE_URL`
   - `AI_API_KEY` *(Server-only)*
   - `AI_VISION_MODEL=GPT-6 Astra`
   - `AI_DAILY_USER_LIMIT=10`
   - `AI_DAILY_GLOBAL_LIMIT=`

   *Note:* If you run `npm run dev` before configuring `.env.local`, CalGym automatically activates an explicitly labeled **Local Demo Mode** backed by browser storage so you can test onboarding, food logging, the AI review dialog, live workouts, charts, and unit/theme toggles right away.

3. **Run the development server:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

## Supabase Database Setup

1. Create a new project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase Dashboard and run the migration files in order:
   - `supabase/migrations/0001_initial_schema.sql`
   - `supabase/migrations/0002_hardening_rpcs.sql` *(Safe to apply idempotently on existing projects; adds advisory locks & stale-row pruning to the AI quota RPC, `api_rate_limits` + `consume_api_rate_limit`, `get_exercise_baselines`, `delete_user_account_data`, and transactional workout RPCs)*
3. Together, these migrations create:
   - All 11 tables (`profiles`, `ai_scan_usage`, `api_rate_limits`, `food_logs`, `saved_foods`, `exercises`, `workout_templates`, `workout_template_exercises`, `workout_sessions`, `workout_sets`, `body_metrics`)
   - Row-Level Security (RLS) policies on every table
   - The `on_auth_user_created` trigger (`public.handle_new_user()`)
   - Service-role RPCs `increment_ai_scan_if_under_limit`, `decrement_ai_scan`, `consume_api_rate_limit`, and `delete_user_account_data`
   - User-scoped workout & baseline RPCs (`save_workout_session_atomic`, `sync_workout_pr_flags`, and `get_exercise_baselines`)
   - Initial seeded strength and cardio exercises (`image_url: null`)
4. Under **Authentication > Providers**, enable **Email** (with **Confirm email** enabled) and optionally **Google OAuth** (set callback URL to `https://<your-domain>/auth/callback`).

## Verification & Testing Commands

```bash
npm test          # Run Vitest unit tests (units, timezone dates, Epley 1RM, PRs, schemas, AI provider, quota)
npm run lint      # Run ESLint
npm run build     # Run Next.js production build and TypeScript typecheck
npm run start     # Start production server locally
```

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the project into [Vercel](https://vercel.com).
3. Add all environment variables from `.env.example` in **Project Settings > Environment Variables**.
4. Deploy. Vercel provides HTTPS out of the box, enabling PWA home-screen installation and mobile camera access.

## License

MIT License. See [LICENSE](./LICENSE).
