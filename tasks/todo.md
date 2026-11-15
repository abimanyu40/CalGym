# CalGym V1 Task Breakdown (`tasks/todo.md`)

## Task 1: Scaffold Next.js App Router + TypeScript + Tailwind CSS + Vitest + PWA Manifest & Icons
**Description:** Set up `package.json`, `tsconfig.json`, `next.config.ts`, Tailwind CSS, `src/app/manifest.ts`, and placeholder monogram PNG icons in `public/icons/`.
**Acceptance criteria:**
- [x] `package.json` includes Next.js, React, TypeScript, Tailwind CSS, Zod, React Hook Form, Recharts, Lucide React, `@supabase/supabase-js`, `@supabase/ssr`, and Vitest
- [x] `src/app/manifest.ts` exports valid PWA manifest with icons (`192x192`, `512x512`, `maskable`, `apple-touch-icon`)
**Verification:**
- [x] Dependencies install cleanly and `npx tsc --noEmit` runs

## Task 2: Author `supabase/migrations/0001_initial_schema.sql` and `src/data/seed-exercises.ts`
**Description:** Create the complete PostgreSQL schema with RLS policies on every table, `auth.users` signup trigger (`handle_new_user`), `workout_sets` CHECK constraint, atomic quota RPCs (`increment_ai_scan_if_under_limit` and `decrement_ai_scan`), and initial seeded strength & cardio exercises (`image_url: null`).
**Acceptance criteria:**
- [x] All 10 tables defined with strict RLS (`auth.uid() = user_id`)
- [x] `increment_ai_scan_if_under_limit` and `decrement_ai_scan` enforce atomic daily user & global limits
- [x] `src/data/seed-exercises.ts` contains strength and cardio exercises across all muscle groups with `image_url: null`
**Verification:**
- [x] SQL syntax and seed types verified

## Task 3: Unit Conversion & Display Module (`src/lib/units.ts` + `tests/units.test.ts`)
**Description:** TDD implementation of canonical `kg` <-> `lbs` and `km` <-> `mi` conversions, 1-decimal display formatting, and drift-free weight editing helpers.
**Acceptance criteria:**
- [x] Failing tests written first in `tests/units.test.ts`
- [x] `100 lbs` displays as `45.4 kg` and round-trips without drift when unedited
**Verification:**
- [x] `npm test -- tests/units.test.ts` passes

## Task 4: Timezone & Local Date Boundary Module (`src/lib/dates.ts` + `tests/dates.test.ts`)
**Description:** TDD implementation of IANA timezone date helpers (`getLocalDateString`, `getLocalDayBoundaries`, `getPreviousDateString`).
**Acceptance criteria:**
- [x] Failing tests written first in `tests/dates.test.ts`
- [x] Correctly resolves local `YYYY-MM-DD` across midnight boundaries (e.g. `Asia/Jakarta` vs `America/New_York`)
**Verification:**
- [x] `npm test -- tests/dates.test.ts` passes

## Task 5: Fitness Math & PR Detection Module (`src/lib/fitness.ts` + `tests/fitness.test.ts`)
**Description:** TDD implementation of Epley 1RM (`weight * (1 + reps / 30)`), session strength volume, and strength-only PR detection.
**Acceptance criteria:**
- [x] Failing tests written first in `tests/fitness.test.ts`
- [x] Cardio sets never receive strength 1RM or PR flags
**Verification:**
- [x] `npm test -- tests/fitness.test.ts` passes

## Task 6: Zod Validation Schemas & AI Provider Module (`src/lib/schemas.ts`, `src/lib/ai/provider.ts` + tests)
**Description:** TDD implementation of form/API Zod schemas and the OpenAI-compatible Vision API wrapper (`src/lib/ai/provider.ts`).
**Acceptance criteria:**
- [x] Failing tests written first in `tests/schemas.test.ts` and `tests/ai-provider.test.ts`
- [x] Enforces 15s timeout, base64 image formatting, and strict Zod validation of AI JSON output
**Verification:**
- [x] `npm test` passes all unit test suites

## Checkpoint: After Tasks 1-6 (Foundation & Core TDD)
- [x] All Vitest unit tests pass (`npm test`)
- [x] TypeScript compiles cleanly

## Task 7: Supabase Browser/Server/Admin Clients, Middleware & Unified Data Store
**Description:** Implement `@supabase/ssr` clients (`client.ts`, `server.ts`, `admin.ts`), Next.js auth middleware (`src/middleware.ts`), and the application state/data layer supporting both Supabase and clearly labeled Local Demo Mode.
**Acceptance criteria:**
- [x] `SUPABASE_SERVICE_ROLE_KEY` and `AI_API_KEY` are strictly server-only
- [x] Unauthenticated users redirect to `/login`; unconfirmed email users redirect to `/verify-email`
**Verification:**
- [x] Middleware and data store compile and handle both Supabase and Local Demo Mode

## Task 8: Auth Pages (`/login`, `/signup`, `/verify-email`, `/onboarding`) & App Shell
**Description:** Build authentication screens, first-time onboarding form, offline detection banner, theme provider, and responsive mobile bottom nav / desktop rail shell.
**Acceptance criteria:**
- [x] Email+Password signup, Google OAuth trigger, email verification screen, and Local Demo Mode entry work
- [x] Onboarding configures unit system, auto-detected IANA timezone, fixed `kcal` & macro targets, and rest timer
**Verification:**
- [x] All auth & onboarding forms validate with Zod and navigate properly

## Task 9: AI Quota & Meal Analysis Route Handlers (`/api/ai/quota`, `/api/ai/analyze-meal`)
**Description:** Implement server route handlers for checking daily scan quota and analyzing meal photos with reserve-first, refund-on-failure semantics.
**Acceptance criteria:**
- [x] Rejects payloads > 2 MB or unconfirmed users
- [x] Reserves quota before calling AI provider and refunds quota via `decrement_ai_scan` on failure
**Verification:**
- [x] Route handlers pass unit/integration verification

## Task 10: Calorie & Macro Tracker Page (`/calories`)
**Description:** Build `/calories` with AI photo upload (client-side compression < 2 MB + HEIC warning), mandatory React Hook Form + Zod review/edit modal, manual food entry, saved foods, and copy from yesterday.
**Acceptance criteria:**
- [x] AI meal estimates always open the mandatory review/edit dialog before saving
- [x] Users can add/delete food logs, save custom foods, and copy yesterday's meals
**Verification:**
- [x] All `/calories` flows verified

## Task 11: Gym & Workout Tracker (`/gym`)
**Description:** Build `/gym` with Exercise Library (seeded + custom strength/cardio exercises), Workout Templates, and Live Workout Logger with full-precision `weight_kg` handling, inline Last Session display, 1RM/Volume calculation, and interactive Rest Timer.
**Acceptance criteria:**
- [x] Unedited strength sets preserve full-precision `weight_kg` without rounding drift
- [x] Built-in rest timer counts down, supports +15s/-15s/pause/skip, and respects `prefers-reduced-motion`
**Verification:**
- [x] Strength and cardio workout logging and templates work end-to-end

## Task 12: Unified Today Dashboard (`/`) & Quick Body Weight Logger
**Description:** Build `/` showing fixed daily `kcal` budget vs consumed, remaining calories, macro progress bars, today's workout summary, body weight logger, and quick action triggers.
**Acceptance criteria:**
- [x] Workouts never add calories back to the daily food budget
- [x] Empty, loading, and error states are explicit and actionable
**Verification:**
- [x] Today dashboard updates immediately when food, workouts, or body weight are logged

## Task 13: Progress & History Page (`/history`)
**Description:** Build `/history` with lazy-loaded Recharts (`next/dynamic` with `ssr: false`) for 7d/30d Calorie Intake vs Fixed Target, Body Weight Trend, Strength Exercise Progression + PR badges, and unified daily timeline.
**Acceptance criteria:**
- [x] Charts are lazy-loaded client-side (`ssr: false`)
- [x] PR badges appear on strength exercises only
**Verification:**
- [x] Timeline and all chart views render accurately in `kg`/`km` and `lbs`/`mi`

## Task 14: Settings & PWA Preferences Page (`/settings`)
**Description:** Build `/settings` with unit toggle (`kg`/`km` <-> `lbs`/`mi`) showing live 1-decimal conversion preview (`100 lbs -> 45.4 kg`), fixed `kcal` & macro targets, rest timer setting, timezone selector, Light/Dark/System theme toggle, and sign out.
**Acceptance criteria:**
- [x] Unit and theme changes persist and immediately update all views
**Verification:**
- [x] Both Light and Dark themes pass WCAG AA contrast and layout checks

## Task 15: Open-Source `README.md`, Full Verification & `antislop` Delivery Gate
**Description:** Write `README.md`, run `npm test`, `npm run lint`, `npm run build`, run contrast checker script, verify live server routes/APIs and every interactive control (R-35), and produce the `antislop` Delivery Gate report.
**Acceptance criteria:**
- [x] `npm test`, `npm run lint`, and `npm run build` exit 0
- [x] Every route, API endpoint, and interactive element verified (R-35)
- [x] Delivery Gate Block 1-4 all PASS
