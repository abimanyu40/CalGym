import React from "react";
import { AppShell } from "@/components/app-shell";
import { ActiveWorkoutProvider } from "@/lib/active-workout";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ActiveWorkoutProvider>
      <AppShell>{children}</AppShell>
    </ActiveWorkoutProvider>
  );
}
