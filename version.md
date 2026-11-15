# CalGym Version History

Current Version: `1.1.1`

## Versioning Format (`A.B.C`)

Every commit describes what changed and is logged under `(Pending version)` in **Changelog** via `/add-exsist-version`. When ready, `/add-new-version` audits all sub-commits of that pending version together and bumps `Current Version` and `package.json` `"version"` by **at most 1** step (`A`, `B`, or `C` incremented by `+1`, e.g., `1.X.X` max to `2.0.0`):

- **`A` (Major / Architectural):** Breaking database or API changes, major redesigns, or milestone releases. Resets `B` and `C` to `0` (max `+1`, e.g. `1.X.X` -> `2.0.0`).
- **`B` (Middle / Feature & Substantial Upgrade):** New features, new endpoints, new pages/workflows, or significant multi-module security/reliability releases. Resets `C` to `0` (max `+1`, e.g. `1.1.X` -> `1.2.0`).
- **`C` (Minor / Patch & Maintenance):** Bug fixes, UI/layout adjustments, validation tweaks, refactors, tests, and documentation/dependency updates (max `+1`, e.g. `1.1.1` -> `1.1.2`).

## Changelog

- `(Pending version)` (2026-11-15)
  - `52ebdcd` - Simplify mobile UI across App Shell, Today, Calories, Gym, History, and Settings while preserving rich desktop views
  - `ae7fe29` - Add CSS-only motion (staggered page enter, modal sheet/pop-in, progress bars grow-in, button press scale) and theme-aware card shadows plus input hover/focus states; respects reduced motion
  - `3f3fa1c` - Add persistent background active workout timer, cross-tab floating workout overlay with live elapsed/rest clocks, service-worker rest notification, and unit tests
  - `(Pending commit)` - Add live background workout notification (Duration + Rest Timer), per-set latest workout carryover across templates/manual exercise adds/Add Set, and cross-tab UI/animation consistency polish
  - `(Pending commit)` - Allow editing logged workout duration in minutes in Edit Session mode and add confirmation summary modal for Finish & Save / Update Logged Session
  - `(Pending commit)` - Remove Body Fat % field and validation from bodyweight logging so only body weight is logged
  - `(Pending commit)` - Fix 13 ponytail-audit issues across middleware auth callback, fail-closed AI quota ledger, bounded rate limiter, cross-user workout isolation & unit conversion, custom exercise delete guard, store concurrency/rollback/UTC/midnight sync, onboarding errors, and history filtering; remove unused clsx/unit helpers, use device timezone helper in Settings, and add tests
- `1.1.1` (2026-11-15)
  - `cb25495` - Support NEXT_PUBLIC_SITE_URL and forwarded host in auth email redirect and callback
- `1.1.0` (2026-11-15)
  - `f542b01` - Harden auth/AI routes and fix 18 audit issues across sync, templates, rest bounds, and forms
  - `51510e4` - Add unit tests and sync version metadata
- `1.0.0` (2026-11-15)
  - `909e9cf` - Initial commit
