# CalGym Version History

Current Version: `1.1.2`

## Versioning Format (`A.B.C`)

Every commit describes what changed and is logged under its version in **Changelog** (`/add-exsist-version` adds commits to the current version; `/add-new-version` bumps `Current Version` and `package.json` `"version"`):

- **`A` (Major / Architectural):** Breaking database or API changes, major redesigns, or milestone releases. Resets `B` and `C` to `0` (e.g. `1.0.0` -> `2.0.0`).
- **`B` (Middle / Feature & Substantial Upgrade):** New features, new endpoints, new pages/workflows, or significant multi-module security/reliability releases. Resets `C` to `0` (e.g. `1.0.0` -> `1.1.0`).
- **`C` (Minor / Patch & Maintenance):** Bug fixes, UI/layout adjustments, validation tweaks, refactors, tests, and documentation/dependency updates (e.g. `1.0.0` -> `1.0.1`).

## Changelog

- `1.1.2` (2026-11-15)
  - `52ebdcd` - Simplify mobile UI across App Shell, Today, Calories, Gym, History, and Settings while preserving rich desktop views
  - `(Pending commit)` - Add CSS-only motion (staggered page enter, modal sheet/pop-in, progress bars grow-in, button press scale) and theme-aware card shadows plus input hover/focus states; respects reduced motion
- `1.1.1` (2026-11-15)
  - `cb25495` - Support NEXT_PUBLIC_SITE_URL and forwarded host in auth email redirect and callback
- `1.1.0` (2026-11-15)
  - `f542b01` - Harden auth/AI routes and fix 18 audit issues across sync, templates, rest bounds, and forms
  - `51510e4` - Add unit tests and sync version metadata
- `1.0.0` (2026-11-15)
  - `909e9cf` - Initial commit
