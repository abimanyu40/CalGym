# CalGym Version History

Current Version: `1.2.0`

## Versioning Format (`A.B.C`)

Every commit describes what changed and is logged under `(Pending version)` in **Changelog** via `/add-exsist-version`. When ready, `/add-new-version` audits all sub-commits of that pending version together and bumps `Current Version` and `package.json` `"version"` by **at most 1** step (`A`, `B`, or `C` incremented by `+1`, e.g., `1.X.X` max to `2.0.0`):

- **`A` (Major / Architectural):** Breaking database or API changes, major redesigns, or milestone releases. Resets `B` and `C` to `0` (max `+1`, e.g. `1.X.X` -> `2.0.0`).
- **`B` (Middle / Feature & Substantial Upgrade):** New features, new endpoints, new pages/workflows, or significant multi-module security/reliability releases. Resets `C` to `0` (max `+1`, e.g. `1.1.X` -> `1.2.0`).
- **`C` (Minor / Patch & Maintenance):** Bug fixes, UI/layout adjustments, validation tweaks, refactors, tests, and documentation/dependency updates (max `+1`, e.g. `1.1.1` -> `1.1.2`).

## Changelog

- `(Pending version)` (2026-11-18)
  - `(Pending commit)` - Add confirmation modals for deleting workout/food logs, discarding/canceling workouts, and replacing active workouts; move Gym past logs to dedicated Past Logs sub-tab and keep templates out of Live Logger; fix Android keyboard dismissal in ModalDialog, mobile number inputs, and mobile set-row layout; keep rest timer alarm audible when minimized via Web Audio scheduling/keepalive and OS notification sound; persist deleted workout templates across reloads; separate History into Calorie Counter and Gym sub-tabs; configure NEXT_PUBLIC_SITE_URL and Vercel production origin fallback for Supabase email verification and OAuth callbacks; apply ponytail-audit fixes (preserve set created_at on session edits for PR order, clean up orphaned sessions on partial write failure, guard formatClock/elapsedSec against NaN, split ActiveWorkoutClockContext to eliminate 1s full-page re-renders, commit custom rest only on blur/Enter, stabilize store callbacks, remove unused deleteBodyMetric and CustomExerciseInputSchema, and add unit tests); evaluate and repair UI using modern-web-guidance and DESIGN.md (upgrade ModalDialog to native `<dialog>` with `showModal()`, `dialog:modal`/`dialog::backdrop` scroll containment, and `autoFocus` on safe ConfirmDialog actions; declare `colorScheme: "light dark"`, `scrollbar-color`, `accent-color`, and 3:1 light/dark contrast tokens including `#EA580C`/`#FB923C` and `--status-danger-fill`; remove staggered fade animations, card drop shadows, button bounce transforms, backdrop-blur chrome, and pulsing dots; flatten nested macro/stat/saved-food/PR card grids into ledger strips; replace legacy `[...arr].sort()` and manual `AbortController` timeouts with `.toSorted()` and `AbortSignal.timeout()`); add detached floating capsule mobile navbar, floating sticky desktop navigation rail, and CSS individual-transform sliding pill indicators with optimistic active state across main navigation and Gym/History segmented tabs; increase corner radii across modals, cards, floating panels (`rounded-3xl`), inner containers/boxes (`rounded-2xl`), inputs/buttons (`rounded-xl`), and tags/progress/History segmented pills (`rounded-full`) to match the floating navbar; unify all buttons into `rounded-full` pill shapes with `icon` and `danger-ghost` variants and `.ui-btn` individual-transform press feedback, group Calories date navigation into one segmented capsule, align card header/dismiss/timezone actions as pills, and tidy Gym session header & meal slot action rows
- `1.2.0` (2026-11-16) — Audited (4 commits; 9 test files / 47 tests passed, lint, tsc, and next build passed)
  - `52ebdcd` - Simplify mobile UI across App Shell, Today, Calories, Gym, History, and Settings while preserving rich desktop views
  - `ae7fe29` - Add CSS-only motion (staggered page enter, modal sheet/pop-in, progress bars grow-in, button press scale) and theme-aware card shadows plus input hover/focus states; respects reduced motion
  - `3f3fa1c` - Add persistent background active workout timer, cross-tab floating workout overlay with live elapsed/rest clocks, service-worker rest notification, and unit tests
  - `9effd82` - Add live background workout notification (Duration + Rest Timer), per-set latest workout carryover, and cross-tab UI/animation polish; allow editing logged workout duration with Finish & Save / Update Logged Session confirmation modal; remove Body Fat % field from bodyweight logging; fix 13 ponytail-audit issues across middleware auth callback, fail-closed AI quota ledger, bounded rate limiter, cross-user workout isolation & unit conversion, custom exercise delete guard, store concurrency/rollback/UTC/midnight sync, onboarding errors, and history filtering, remove unused clsx/unit helpers, use device timezone helper in Settings, and add tests
- `1.1.1` (2026-11-15)
  - `cb25495` - Support NEXT_PUBLIC_SITE_URL and forwarded host in auth email redirect and callback
- `1.1.0` (2026-11-15)
  - `f542b01` - Harden auth/AI routes and fix 18 audit issues across sync, templates, rest bounds, and forms
  - `51510e4` - Add unit tests and sync version metadata
- `1.0.0` (2026-11-15)
  - `909e9cf` - Initial commit
