import React from "react";
import Link from "next/link";
import { OfflineBanner } from "@/components/offline-banner";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <OfflineBanner />
      <header className="border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="max-w-md mx-auto flex items-center justify-between">
          <Link
            href="/login"
            className="text-lg font-extrabold tracking-tight text-[var(--text-primary)] inline-flex items-center gap-2 min-h-[44px]"
          >
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-xs font-black text-white">
              CG
            </span>
            <span>CalGym</span>
          </Link>
          <span className="text-xs font-mono text-[var(--text-secondary)]">
            V1 Open-Source PWA
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md">{children}</div>
      </main>

      <footer className="border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 text-center text-xs text-[var(--text-secondary)]">
        CalGym (MIT License) | Fixed Daily Calorie & Strength Logbook
      </footer>
    </div>
  );
}
