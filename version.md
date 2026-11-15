# CalGym Version History

Current Version: `1.1.1`

## Versioning Format (`A.B.C`)

Every commit pushed to GitHub must update `Current Version` below, sync `"version"` in `package.json`, and log an entry under **Changelog**:

- **`A` (Major / Architectural):** Breaking database or API changes, major redesigns, or milestone releases. Resets `B` and `C` to `0` (e.g. `1.0.0` -> `2.0.0`).
- **`B` (Middle / Feature & Substantial Upgrade):** New features, new endpoints, new pages/workflows, or significant multi-module security/reliability releases. Resets `C` to `0` (e.g. `1.0.0` -> `1.1.0`).
- **`C` (Minor / Patch & Maintenance):** Bug fixes, UI/layout adjustments, validation tweaks, refactors, tests, and documentation/dependency updates (e.g. `1.0.0` -> `1.0.1`).

## Changelog

- `1.1.1` (2026-11-15) - Pending commit - Commits: "Support NEXT_PUBLIC_SITE_URL and forwarded host in auth email redirect and callback"
- `1.1.0` (2026-11-15) - Commits `f542b01` (`"Audit"`), `51510e4` (`"Audit_two"`) - "Harden auth/AI routes, fix 18 audit issues across sync, templates, rest bounds, forms, add unit tests, and sync version metadata"
- `1.0.0` (2026-11-15) - Commit `909e9cf` - Commits: "Initial commit"
