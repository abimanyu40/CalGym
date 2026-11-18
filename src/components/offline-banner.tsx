"use client";

import React, { useSyncExternalStore } from "react";
import { WifiOff } from "lucide-react";

function subscribeOfflineStatus(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function getOfflineSnapshot(): boolean {
  return !navigator.onLine;
}

function getServerOfflineSnapshot(): boolean {
  return false;
}

export function OfflineBanner() {
  const isOffline = useSyncExternalStore(
    subscribeOfflineStatus,
    getOfflineSnapshot,
    getServerOfflineSnapshot
  );

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full bg-[var(--status-warning-bg)] border-b border-[var(--status-warning)] px-4 py-2.5 text-xs sm:text-sm font-medium text-[var(--status-warning)] flex items-center justify-center gap-2"
    >
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>
        You are currently offline. Internet connection is required to sync logs and analyze meal photos with AI.
      </span>
    </div>
  );
}
