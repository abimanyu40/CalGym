"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Utensils,
  Dumbbell,
  LineChart,
  Settings,
  Sun,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Database,
  Timer,
  X,
  ArrowRight,
} from "lucide-react";
import { isValidUuid, useCalGym } from "@/lib/store";
import {
  formatClock,
  useActiveWorkout,
  useActiveWorkoutClock,
} from "@/lib/active-workout";
import { getPairedDistanceUnit } from "@/lib/units";
import { formatTimezoneWithUtcOffset } from "@/lib/dates";
import { OfflineBanner } from "@/components/offline-banner";
import { cn } from "@/components/ui/primitives";

interface NavItem {
  href: string;
  label: string;
  group: "daily" | "system";
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Today", group: "daily", icon: LayoutDashboard },
  { href: "/calories", label: "Calories", group: "daily", icon: Utensils },
  { href: "/gym", label: "Gym", group: "daily", icon: Dumbbell },
  { href: "/history", label: "History", group: "system", icon: LineChart },
  { href: "/settings", label: "Settings", group: "system", icon: Settings },
];

function SidebarWorkoutClockBadge() {
  const { elapsedSec } = useActiveWorkoutClock();
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full bg-[var(--status-success-bg)] border border-[var(--status-success)] px-2 py-0.5 text-[10px] font-mono font-bold text-[var(--status-success)] tabular-nums"
      title="Workout active in background"
    >
      <span
        className="h-1.5 w-1.5 rounded-full bg-[var(--status-success)]"
        aria-hidden="true"
      />
      {formatClock(elapsedSec)}
    </span>
  );
}

function FloatingWorkoutOverlay({
  workoutName,
  completedSetsCount,
  totalSetsCount,
  restRunning,
  toggleRest,
  onDismiss,
}: {
  workoutName: string;
  completedSetsCount: number;
  totalSetsCount: number;
  restRunning: boolean;
  toggleRest: () => void;
  onDismiss: () => void;
}) {
  const { elapsedSec, restRemainingSec } = useActiveWorkoutClock();
  return (
    <aside
      aria-label="Active workout in progress"
      className="ui-popup-enter ui-glass-floating fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] inset-x-3 md:inset-x-auto md:bottom-5 md:right-5 md:w-[390px] z-40 rounded-3xl border-2 border-[var(--accent-primary)] p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <Link
          href="/gym"
          className="flex-1 min-w-0 flex items-center gap-2.5 group rounded-xl focus:outline-none"
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
            <Dumbbell className="h-4 w-4" aria-hidden="true" />
            <span
              className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[var(--status-success)] ring-2 ring-[var(--bg-surface)]"
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs sm:text-sm font-extrabold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] transition-colors">
                {workoutName || "Workout Session"}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] tabular-nums">
              <span className="font-mono font-bold text-[var(--status-success)]">
                {formatClock(elapsedSec)}
              </span>
              <span aria-hidden="true">|</span>
              <span>
                {completedSetsCount}/{totalSetsCount} sets
              </span>
              {restRemainingSec > 0 && (
                <>
                  <span aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-1 font-mono font-bold text-[var(--accent-text)]">
                    <Timer className="h-3 w-3" aria-hidden="true" />
                    Rest {formatClock(restRemainingSec)}
                    {!restRunning && " (Paused)"}
                  </span>
                </>
              )}
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-1.5 shrink-0">
          {restRemainingSec > 0 && (
            <button
              type="button"
              onClick={toggleRest}
              className="ui-btn min-h-[36px] rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] px-3 py-1 text-[11px] font-bold text-[var(--text-primary)] hover:bg-[var(--border-default)]"
            >
              {restRunning ? "Pause" : "Resume"}
            </button>
          )}
          <Link
            href="/gym"
            className="ui-btn ui-btn-primary inline-flex min-h-[36px] items-center gap-1 rounded-full bg-[var(--accent-primary)] px-3.5 py-1 text-xs font-bold text-white hover:bg-[var(--accent-hover)]"
          >
            <span>Open</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Hide workout overlay on this tab (workout keeps running in background)"
            title="Hide overlay on this tab (keeps running in background)"
            className="ui-btn inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    profile,
    updateProfile,
    isDemoMode,
    isReady,
    dbSyncWarning,
    dismissDbSyncWarning,
  } = useCalGym();
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [copiedGrantSql, setCopiedGrantSql] = useState(false);
  // Dismissing the floating workout bar hides it for the current tab visit;
  // navigating to another tab or back to Gym brings it back while the workout is active.
  const [dismissedOnPath, setDismissedOnPath] = useState<string | null>(null);
  const [prevPathname, setPrevPathname] = useState(pathname);
  const [optimisticHref, setOptimisticHref] = useState<string | null>(null);

  if (pathname !== prevPathname) {
    setPrevPathname(pathname);
    setOptimisticHref(null);
  }

  const {
    active: workoutActive,
    workoutName,
    blocks: workoutBlocks,
    restRunning,
    toggleRest,
  } = useActiveWorkout();

  const totalSetsCount = workoutBlocks.reduce(
    (acc, b) => acc + b.sets.length,
    0
  );
  const completedSetsCount = workoutBlocks.reduce(
    (acc, b) => acc + b.sets.filter((s) => s.completed).length,
    0
  );
  const onGymRoute = pathname === "/gym" || pathname.startsWith("/gym/");
  const showWorkoutOverlay =
    workoutActive && !onGymRoute && dismissedOnPath !== pathname;

  useEffect(() => {
    if (
      isReady &&
      !isDemoMode &&
      !dbSyncWarning &&
      isValidUuid(profile.id) &&
      !profile.onboarding_completed &&
      pathname !== "/onboarding"
    ) {
      router.replace("/onboarding");
    }
  }, [
    isReady,
    isDemoMode,
    dbSyncWarning,
    profile.id,
    profile.onboarding_completed,
    pathname,
    router,
  ]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "WORKOUT_NOTIFICATION_CLICKED") {
        router.push("/gym");
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [router]);

  const distUnit = getPairedDistanceUnit(profile.weight_unit);

  const handleCopyGrantSql = async () => {
    const sqlSnippet = [
      "insert into public.profiles (id, email) select id, coalesce(email, '') from auth.users on conflict (id) do nothing;",
      "grant usage on schema public to anon, authenticated, service_role;",
      "grant all on all tables in schema public to authenticated, service_role;",
      "grant all on all sequences in schema public to authenticated, service_role;",
      "grant select on public.exercises to anon;",
      "alter default privileges in schema public grant all on tables to authenticated, service_role;",
      "alter default privileges in schema public grant all on sequences to authenticated, service_role;",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(sqlSnippet);
      setCopiedGrantSql(true);
      setTimeout(() => setCopiedGrantSql(false), 3000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const toggleQuickTheme = () => {
    const next = profile.theme === "dark" ? "light" : "dark";
    updateProfile({ theme: next });
  };

  const getNavIndex = (path: string) =>
    Math.max(
      0,
      NAV_ITEMS.findIndex((item) =>
        item.href === "/"
          ? path === "/"
          : path === item.href || path.startsWith(`${item.href}/`)
      )
    );

  const currentRouteIndex = getNavIndex(pathname);
  const [navMotion, setNavMotion] = useState<{
    path: string;
    prevIndex: number;
    dir: "forward" | "backward";
    animate: boolean;
  }>({
    path: pathname,
    prevIndex: currentRouteIndex,
    dir: "forward",
    animate: false,
  });

  let navDirection = navMotion.dir;
  let shouldAnimatePage = navMotion.animate;
  if (pathname !== navMotion.path) {
    navDirection =
      currentRouteIndex >= navMotion.prevIndex ? "forward" : "backward";
    shouldAnimatePage = true;
    setNavMotion({
      path: pathname,
      prevIndex: currentRouteIndex,
      dir: navDirection,
      animate: true,
    });
  }

  const effectivePath = optimisticHref ?? pathname;

  const isNavActive = (href: string) => {
    if (href === "/") return effectivePath === "/";
    return effectivePath === href || effectivePath.startsWith(`${href}/`);
  };

  const activeNavIndex = getNavIndex(effectivePath);

  const handleNavClick = (href: string) => {
    if (!isNavActive(href)) {
      setOptimisticHref(href);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <OfflineBanner />

      {dbSyncWarning && (
        <div
          role="alert"
          aria-label="Database synchronization notice"
          className="ui-popup-enter bg-[var(--bg-muted)] border-b border-[var(--status-warning)] px-3 py-2 text-xs text-[var(--text-primary)] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Database
              className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]"
              aria-hidden="true"
            />
            <span>{dbSyncWarning}</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyGrantSql}
              className="ui-btn rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--bg-primary)] min-h-[32px]"
            >
              {copiedGrantSql ? "Copied SQL Fix" : "Copy SQL Fix for Supabase"}
            </button>
            <button
              type="button"
              onClick={dismissDbSyncWarning}
              className="ui-btn rounded-full px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] min-h-[32px]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {isDemoMode && (
        <div
          role="region"
          aria-label="Environment mode notice"
          className="bg-[var(--bg-muted)] border-b border-[var(--border-default)] px-3 py-1.5 text-xs text-[var(--text-secondary)] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
            <Database className="h-3.5 w-3.5 text-[var(--accent-text)]" aria-hidden="true" />
            <span>
              Local Demo Mode: Supabase env vars not configured in .env.local. Entries persist in browser storage.
            </span>
          </span>
          <Link
            href="/onboarding"
            className="ui-btn rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--accent-text)] hover:border-[var(--accent-primary)] min-h-[32px] inline-flex items-center"
          >
            Edit Onboarding Targets
          </Link>
        </div>
      )}

      {/* Top Mobile & Tablet Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] min-h-[44px] inline-flex items-center gap-2"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-xs font-black text-white">
              CG
            </span>
            <span>CalGym</span>
          </Link>
          <span className="hidden sm:inline-flex items-center rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-mono font-semibold text-[var(--text-secondary)] uppercase tabular-nums">
            {profile.weight_unit} / {distUnit}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/settings#timezone-section"
            title="Change timezone in Settings"
            className="ui-btn hidden sm:inline-flex items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-muted)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] font-mono"
          >
            {formatTimezoneWithUtcOffset(profile.timezone)}
          </Link>
          <button
            type="button"
            onClick={toggleQuickTheme}
            aria-label={
              profile.theme === "dark"
                ? "Switch to light theme"
                : "Switch to dark theme"
            }
            className="ui-btn min-h-[44px] min-w-[44px] inline-flex items-center justify-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-muted)] px-3.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--border-default)]"
          >
            {profile.theme === "dark" ? (
              <>
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Light</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </>
            )}
          </button>
        </div>
      </header>

      <div className="flex-1 flex">
        {/* Desktop & Tablet Floating Navigation Rail */}
        <aside
          aria-label="Desktop navigation rail"
          className={cn(
            "hidden md:flex flex-col justify-between border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shrink-0 transition-[width] duration-200 md:my-4 md:ml-4 md:rounded-3xl md:sticky md:top-[4.5rem] md:self-start md:min-h-[400px] md:max-h-[calc(100dvh-6rem)] floating-desktop-rail",
            railCollapsed ? "w-20" : "w-60"
          )}
        >
          <nav aria-label="Main navigation">
            {!railCollapsed && (
              <p className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
                Navigation
              </p>
            )}
            <div className="relative">
              <span
                aria-hidden="true"
                style={{ "--nav-index": activeNavIndex } as React.CSSProperties}
                className="desktop-nav-pill pointer-events-none absolute top-0 left-0 right-0 h-1/5 py-0.5"
              >
                <span className="block h-full w-full rounded-xl bg-[var(--bg-muted)] border border-[var(--border-default)] border-l-4 border-l-[var(--accent-primary)]" />
              </span>
              <ul className="relative z-10 grid grid-rows-5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = isNavActive(item.href);
                  return (
                    <li key={item.href} className="py-0.5">
                      <Link
                        href={item.href}
                        prefetch={true}
                        onClick={() => handleNavClick(item.href)}
                        aria-current={active ? "page" : undefined}
                        aria-label={railCollapsed ? item.label : undefined}
                        title={railCollapsed ? item.label : undefined}
                        className={cn(
                          "floating-nav-link min-h-[44px] flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-200",
                          railCollapsed && "justify-center px-0",
                          active
                            ? "font-bold text-[var(--text-primary)]"
                            : "font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        <Icon
                          className="floating-nav-item-icon h-5 w-5 shrink-0"
                          aria-hidden={true}
                        />
                        {!railCollapsed && (
                          <span className="flex-1 flex items-center justify-between">
                            <span>{item.label}</span>
                            {item.href === "/gym" && workoutActive && (
                              <SidebarWorkoutClockBadge />
                            )}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          </nav>

          <div className="pt-3 border-t border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => setRailCollapsed((c) => !c)}
              aria-expanded={!railCollapsed}
              aria-label={
                railCollapsed
                  ? "Expand navigation sidebar"
                  : "Collapse navigation sidebar"
              }
              className="w-full min-h-[44px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] transition-colors"
            >
              {railCollapsed ? (
                <PanelLeftOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <>
                  <PanelLeftClose className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Collapse Sidebar</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Main Content Landmark with bottom padding for floating mobile nav clearance */}
        <main
          id="main-content"
          aria-busy={!isReady}
          className={cn(
            "flex-1 w-full max-w-5xl mx-auto overflow-x-hidden px-3 sm:px-4 pt-3.5 sm:pt-5 md:pb-10",
            showWorkoutOverlay ? "pb-44" : "pb-28"
          )}
        >
          <div
            key={pathname}
            data-nav-dir={navDirection}
            className={shouldAnimatePage ? "page-directional-enter" : undefined}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Floating Active Workout Overlay on non-Gym tabs */}
      {showWorkoutOverlay && (
        <FloatingWorkoutOverlay
          workoutName={workoutName}
          completedSetsCount={completedSetsCount}
          totalSetsCount={totalSetsCount}
          restRunning={restRunning}
          toggleRest={toggleRest}
          onDismiss={() => setDismissedOnPath(pathname)}
        />
      )}

      {/* Footer Landmark */}
      <footer className="hidden md:block border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-6 py-3 text-xs text-[var(--text-secondary)]">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <span>CalGym (MIT License)</span>
          <span className="tabular-nums">
            Daily Target: {profile.calorie_target_kcal} kcal ({profile.weight_unit.toUpperCase()} / {distUnit.toUpperCase()})
          </span>
        </div>
      </footer>

      {/* Mobile Floating Capsule Navigation Bar (< 768px) with animated sliding indicator */}
      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-[calc(100%-1.5rem)] max-w-[420px] z-40 rounded-full p-1.5 floating-nav-dock"
      >
        <div className="relative">
          <span
            aria-hidden="true"
            style={{ "--nav-index": activeNavIndex } as React.CSSProperties}
            className="floating-nav-pill pointer-events-none absolute top-0 bottom-0 left-0 w-1/5 rounded-full"
          />
          <ul className="relative z-10 grid grid-cols-5 items-center">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={true}
                    onClick={() => handleNavClick(item.href)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "floating-nav-link min-h-[50px] flex flex-col items-center justify-center rounded-full px-1 py-1 text-[10px] leading-tight transition-colors duration-200",
                      active
                        ? "font-bold text-white"
                        : "font-medium text-slate-300 hover:text-white"
                    )}
                  >
                    <span className="relative">
                      <Icon
                        className="floating-nav-item-icon h-5 w-5 mb-0.5"
                        aria-hidden={true}
                      />
                      {item.href === "/gym" && workoutActive && (
                        <span
                          className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-[#4ADE80] ring-2 ring-slate-900"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="truncate max-w-full">{item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </div>
  );
}
