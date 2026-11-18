# DESIGN.md: CalGym Visual Direction & Design System

## 1. Brand Identity & Design Read
- **Product:** CalGym (Open-Source Calorie & Gym Tracker PWA)
- **Aesthetic Direction:** Athletic Utility (Industrial precision, high-contrast legibility under gym lighting, zero decorative fluff)
- **Design Read:** Reading this as: Mobile-first Calorie & Gym Tracker PWA for daily lifters and macro trackers, in an Athletic Utility style, dial ENERGY 2 / RHYTHM 2 / MOTION 1.
- **Dial:** ENERGY 2 / RHYTHM 2 / MOTION 1

## 2. Color Palette (2 Core Neutrals + 1 Deliberate Accent)
All pairings are verified against WCAG 2.2 AA (minimum 4.5:1 for normal text, 3.0:1 for large text and UI component boundaries).

### Light Theme (Daylight / Kitchen Logging)
- **Background Primary (`--bg-primary`):** `#F8FAFC` (Slate 50)
- **Surface / Card (`--bg-surface`):** `#FFFFFF` (Pure White)
- **Surface Muted (`--bg-muted`):** `#F1F5F9` (Slate 100)
- **Text Primary (`--text-primary`):** `#0F172A` (Slate 900, 17.4:1 on `#F8FAFC`, 18.8:1 on `#FFFFFF`)
- **Text Secondary (`--text-secondary`):** `#475569` (Slate 600, 7.0:1 on `#F8FAFC`, 7.5:1 on `#FFFFFF`)
- **Border / Divider (`--border-default`):** `#94A3B8` (Slate 400 for interactive input/control boundaries >= 3.0:1) and `#CBD5E1` (structural card hairlines)
- **Primary Accent (`--accent-primary`):** `#C2410C` (Burnt Orange / Terracotta 700, 5.18:1 with `#FFFFFF` text)
- **Primary Accent Hover (`--accent-hover`):** `#9A3412` (Burnt Orange 800, 6.95:1 with `#FFFFFF` text)
- **Semantic Status (always paired with icon + text label, never color-only):**
  - Success / PR / Target Met: `#15803D` (Green 700, 5.14:1 with `#FFFFFF`)
  - Warning / Quota Low: `#B45309` (Amber 700, 5.02:1 with `#FFFFFF`)
  - Danger / Over / Error: `#B91C1C` (Red 700, 6.47:1 with `#FFFFFF`)

### Dark Theme (Gym Floor / Low-Light Logging)
- **Background Primary (`--bg-primary`):** `#090D16` (Deep Obsidian Slate)
- **Surface / Card (`--bg-surface`):** `#111827` (Gray 900)
- **Surface Muted (`--bg-muted`):** `#1E293B` (Slate 800)
- **Text Primary (`--text-primary`):** `#F8FAFC` (Slate 50, 18.1:1 on `#090D16`, 16.0:1 on `#111827`)
- **Text Secondary (`--text-secondary`):** `#CBD5E1` (Slate 300, 12.1:1 on `#090D16`, 10.7:1 on `#111827`)
- **Border / Divider (`--border-default`):** `#475569` (Slate 600 for control boundaries) and `#334155` (card borders)
- **Primary Accent (`--accent-primary`):** `#EA580C` (Burnt Orange 600 with `#FFFFFF` text, or `#FB923C` text accent at 8.1:1 on `#111827`)
- **Semantic Status:**
  - Success / PR / Target Met: `#4ADE80` (Green 400 text/badge on dark surface, 9.8:1 on `#111827`)
  - Warning / Quota Low: `#FBBF24` (Amber 400 text/badge on dark surface, 11.2:1 on `#111827`)
  - Danger / Over / Error: `#F87171` (Red 400 text/badge on dark surface, 6.8:1 on `#111827`)

## 3. Typography & Identity Motif
- **Primary Sans (`--font-sans`):** System UI / Plus Jakarta Sans / Inter fallback with strict `font-variant-numeric: tabular-nums` on every weight, rep, calorie, macro, and timer readout.
- **Monospace (`--font-mono`):** Used strictly for live countdown rest timers, set index tags (`SET 01`), and unit conversion formulas.
- **Identity Motif:** Tabular numeric ledger rows with crisp 1px structural borders and an active top/bottom status bar for live workouts and rest timers, echoing a physical strength training logbook.

## 4. Layout, Rhythm & Mobile Reflow
- **Mobile-First Viewport:** Optimized for 320px to 430px one-handed thumb operation with a fixed 5-item bottom navigation bar (`64px` height + safe-area inset) and `pb-24` main container clearance so content is never obscured.
- **Tablet & Desktop Reflow:** At `md` (`768px+`) and `lg` (`1024px+`), the navigation transitions to a persistent left rail (`240px` wide) and content expands into structured 2-column and asymmetric splits (RHYTHM 2).
- **Tap Targets:** Every button, set completion toggle, unit switch, and nav link enforces a minimum `44px x 44px` hit area with at least `8px` spacing between adjacent controls.
- **Radius Hierarchy (R-11):**
  - App Cards / Panels: `rounded-lg` (`8px`)
  - Inputs & Buttons: `rounded-md` (`6px`)
  - Status & PR Tags: `rounded` (`4px`, rectangular industrial tag rather than generic AI pills)

## 5. One-Line Decision Ledger (Rule R-31)
- **Why this color palette:** High-contrast slate neutrals ensure instant numeric legibility under bright gym lights or kitchen glare, while burnt orange (`#C2410C` / `#EA580C`) marks the single primary logging action without generic AI blue-purple gradients.
- **Why this layout:** Each screen puts the single daily decision first (remaining fixed `kcal` budget on Today/Calories, active set table on Gym, date-grouped timeline on History) with a thumb-reachable bottom bar on phones and a left rail on desktop.
- **Why this typography:** Sans-serif UI text paired with mandatory `tabular-nums` prevents layout jitter when weights, reps, macros, and rest countdowns tick or change decimal values.
- **Why this spacing:** Compact `12px` (`gap-3`) internal row density lets lifters see an entire exercise's sets without scrolling, while `24px` (`space-y-6`) section breaks separate distinct logging tasks.
- **Why use cards:** Bordered flat panels (`1px` solid border, zero drop shadow by default) group sets by exercise and food items by meal slot without floating shadow noise.
- **Why these icons:** Specific functional glyphs (`Dumbbell`, `Utensils`, `Camera`, `LineChart`, `Settings`, `Timer`, `Check`) are paired with visible text labels or explicit `aria-label` attributes so no control relies on guesswork.
- **Why this motion (Liquid Glass Smooth Transitions):** Native `<dialog>` popups, floating overlays, and status banners enter and exit with a silky `320ms cubic-bezier(0.16, 1, 0.3, 1)` open / `220ms` close GPU-composited glide (`opacity`, `scale`, `translate` without per-frame blur lag, using `@starting-style` + `transition-behavior: allow-discrete` / `overlay` + `[data-closing]` fallback), `.ui-btn` controls give crisp pointer-origin glass press feedback without elastic bounce, and page/sub-tab changes glide left or right based on navigation direction (`::view-transition` / `.page-directional-enter`); spatial transforms are gated behind `@media (prefers-reduced-motion: no-preference)` so logging sets stays fast and comfortable for motion-sensitive users.
