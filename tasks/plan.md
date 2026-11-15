# Implementation Plan: CalGym V1 (Open-Source Calorie & Gym Tracker PWA)

Source spec: `PRD/prd.md` and `DESIGN.md`

## Overview
Build CalGym V1 as a single unified Next.js (App Router) Progressive Web App combining AI-assisted meal photo calorie/macro tracking and gym workout tracking (strength and cardio). The app uses Supabase PostgreSQL + Auth + RLS for persistence and server-only atomic RPCs for the 10/day AI Vision scan quota, while also providing an explicitly labeled Local Demo Mode when Supabase environment variables are not configured so the entire application can be run, tested, and verified out of the box.

## Architecture Decisions
- **Single Next.js App Router Project:** All pages (`src/app/(auth)` and `src/app/(app)`), API routes (`src/app/api/ai/analyze-meal` and `src/app/api/ai/quota`), and PWA manifest (`src/app/manifest.ts`) live in one repository.
- **Canonical Full-Precision Storage (`kg` and `km`):** All weights and distances are stored canonically in `kg` and `km` as full-precision numbers and converted/rounded to 1 decimal place for display only. Unedited sets preserve their exact canonical `weight_kg` to prevent rounding drift.
- **User Local Timezone Everywhere:** Every date key (`YYYY-MM-DD`) and local day boundary (`startOfDayISO`, `endOfDayISO`) is computed using the user's IANA timezone (`Intl.DateTimeFormat` / timezone offset calculation), never server UTC.
- **Fixed Daily Calorie Budget:** Gym and cardio workouts never add calories back to the daily food calorie target.
- **Swappable OpenAI-Compatible Vision Provider (`src/lib/ai/provider.ts`):** Uses `AI_API_BASE_URL`, `AI_API_KEY`, and `AI_VISION_MODEL` (default `Haiku-5.5`) with a 15-second timeout, strict Zod response validation, immediate photo discard, and reserve-first / refund-on-failure quota management.
- **Honest Local Demo Fallback:** When `NEXT_PUBLIC_SUPABASE_URL` is unconfigured or set to the example placeholder in local development, the app displays an explicit banner (`Local Demo Mode: Supabase env vars not configured`) and persists all state in browser storage so every screen, form, chart, and flow is interactive and verifiable.

## Task List

### Phase 1: Project Foundation & Database Schema
- [x] Task 1: Scaffold Next.js App Router + TypeScript + Tailwind CSS + Vitest + PWA Manifest & Icons
- [x] Task 2: Author `supabase/migrations/0001_initial_schema.sql` and `src/data/seed-exercises.ts`

### Checkpoint: Foundation
- [x] Project compiles and SQL migration covers all tables, RLS, triggers, and RPCs

### Phase 2: Core Domain Modules (TDD)
- [x] Task 3: Unit Conversion & Display Module (`src/lib/units.ts` + `tests/units.test.ts`)
- [x] Task 4: Timezone & Local Date Boundary Module (`src/lib/dates.ts` + `tests/dates.test.ts`)
- [x] Task 5: Fitness Math & PR Detection Module (`src/lib/fitness.ts` + `tests/fitness.test.ts`)
- [x] Task 6: Zod Validation Schemas & AI Provider Module (`src/lib/schemas.ts`, `src/lib/ai/provider.ts` + tests)

### Checkpoint: Core Domain TDD
- [x] All Vitest unit tests pass (`npm test`)

### Phase 3: Auth, Middleware, Data Layer & Onboarding
- [x] Task 7: Supabase Browser/Server/Admin Clients, Middleware & Unified Data Store
- [x] Task 8: Auth Pages (`/login`, `/signup`, `/verify-email`, `/onboarding`) & App Shell Navigation

### Checkpoint: Auth & Shell
- [x] Auth flow, email confirmation check, onboarding form, and responsive shell work end-to-end

### Phase 4: AI Meal API & Calorie Tracker (`/calories`)
- [x] Task 9: AI Quota & Meal Analysis Route Handlers (`/api/ai/quota`, `/api/ai/analyze-meal`)
- [x] Task 10: Calorie & Macro Tracker Page (`/calories`) with Mandatory AI Review Dialog, Manual Log, Saved Foods & Copy Yesterday

### Phase 5: Gym & Workout Tracker (`/gym`)
- [x] Task 11: Exercise Library, Custom Exercises, Workout Templates & Live Workout Logger with Rest Timer (`/gym`)

### Phase 6: Dashboard (`/`), History (`/history`) & Settings (`/settings`)
- [x] Task 12: Unified Today Dashboard (`/`) & Quick Body Weight Logger
- [x] Task 13: Progress & History Page (`/history`) with Lazy-Loaded Recharts & Strength PR Badges
- [x] Task 14: Settings & PWA Preferences Page (`/settings`) with Live Unit Toggle & Light/Dark/System Theme

### Phase 7: Open-Source Docs, Browser Verification & Delivery Gate
- [x] Task 15: Author `README.md`, run full test/lint/build suite, verify contrast & live runtime/control verification (R-35), and run `antislop` Delivery Gate

## Risks and Mitigations
| Risk | Impact | Mitigation |
|------|--------|------------|
| Copilotku / custom AI provider rejects image payload or times out | High | Enforce 15s `AbortController` timeout, validate JSON with Zod, and refund reserved scan quota via `decrement_ai_scan` on any provider error |
| Rounding drift when switching `kg` <-> `lbs` | Med | Store full-precision `weight_kg` and `distance_km`; only recalculate canonical `weight_kg` when the user dirty-edits the weight input |
| Server UTC mismatch with user's local day | High | Compute `YYYY-MM-DD` and ISO day boundaries in `src/lib/dates.ts` using the user's stored IANA `timezone` |
| Missing `.env.local` during local evaluation | Med | Provide clearly labeled Local Demo Mode fallback when Supabase env vars are placeholders so all UI flows can be verified |
