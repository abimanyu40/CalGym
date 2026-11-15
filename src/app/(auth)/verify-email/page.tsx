"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getAuthCallbackUrl } from "@/lib/supabase/config";

export default function VerifyEmailPage() {
  const router = useRouter();
  const { isDemoMode, profile } = useCalGym();
  const [targetEmail, setTargetEmail] = useState(
    profile.email !== "demo@calgym.local" ? profile.email : ""
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    let active = true;
    async function resolveEmail() {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const fromQuery = params.get("email")?.trim();
        const fromSession = window.sessionStorage
          .getItem("calgym_pending_verify_email")
          ?.trim();
        if (fromQuery) {
          if (active) setTargetEmail(fromQuery);
          return;
        }
        if (fromSession) {
          if (active) setTargetEmail(fromSession);
          return;
        }
      }

      if (!isDemoMode) {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (active && user?.email) {
          setTargetEmail(user.email);
          return;
        }
      }

      if (active && profile.email && profile.email !== "demo@calgym.local") {
        setTargetEmail(profile.email);
      }
    }
    resolveEmail();
    return () => {
      active = false;
    };
  }, [isDemoMode, profile.email]);

  const handleResend = async () => {
    setErrorMessage(null);
    setStatusMessage(null);

    const emailToUse =
      targetEmail.trim() ||
      (profile.email !== "demo@calgym.local" ? profile.email : "");

    if (!emailToUse || !emailToUse.includes("@")) {
      setErrorMessage("Enter your email address below to resend confirmation.");
      return;
    }

    if (isDemoMode) {
      setStatusMessage(
        `Demo confirmation email simulated for ${emailToUse}. Click "Confirm Email & Continue to Onboarding" below.`
      );
      return;
    }

    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: emailToUse,
      options: {
        emailRedirectTo: getAuthCallbackUrl("/onboarding"),
      },
    });
    if (error) {
      setErrorMessage(error.message);
    } else {
      setStatusMessage(
        `Confirmation email sent to ${emailToUse}. Check your inbox and spam folder.`
      );
    }
  };

  const handleVerifyCheck = async () => {
    setIsChecking(true);
    setErrorMessage(null);
    try {
      if (isDemoMode) {
        document.cookie =
          "calgym_demo_session=authenticated; path=/; max-age=2592000; SameSite=Lax";
        router.push("/onboarding");
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user?.email_confirmed_at) {
        router.push("/onboarding");
      } else {
        setErrorMessage(
          "Your email is not confirmed yet. Click the link in your confirmation email first."
        );
      }
    } finally {
      setIsChecking(false);
    }
  };

  return (
    <Card className="space-y-5">
      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-md bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)] flex items-center justify-center shrink-0">
          <MailCheck className="h-5 w-5" aria-hidden="true" />
        </div>
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
            Confirm your email address
          </h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Mandatory verification gate (user.email_confirmed_at)
          </p>
        </div>
      </div>

      <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
        We sent a verification link to{" "}
        <strong className="text-[var(--text-primary)]">
          {targetEmail || profile.email}
        </strong>
        . CalGym requires a confirmed email before unlocking your 10 daily AI meal scans and cloud workout sync.
      </p>

      <div>
        <Label htmlFor="verify-email-input">Account Email for Resend</Label>
        <Input
          id="verify-email-input"
          type="email"
          placeholder="email@example.com"
          value={targetEmail}
          onChange={(e) => setTargetEmail(e.target.value)}
        />
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-md border border-[var(--status-success)] bg-[var(--status-success-bg)] p-3 text-xs font-medium text-[var(--status-success)] flex items-start gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="rounded-md border border-[var(--status-danger)] bg-[var(--status-danger-bg)] p-3 text-xs font-medium text-[var(--status-danger)] flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      <div className="space-y-2.5">
        <Button
          type="button"
          variant="primary"
          className="w-full"
          onClick={handleVerifyCheck}
          disabled={isChecking}
        >
          <span>
            {isDemoMode
              ? "Confirm Email & Continue to Onboarding"
              : isChecking
                ? "Checking verification..."
                : "I Confirmed My Email, Continue"}
          </span>
        </Button>

        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={handleResend}
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Resend Confirmation Email</span>
        </Button>
      </div>

      <div className="pt-2 border-t border-[var(--border-default)] text-center">
        <Link
          href="/login"
          className="text-xs font-semibold text-[var(--accent-primary)] underline py-2 px-2 inline-block"
        >
          Return to Sign In
        </Link>
      </div>
    </Card>
  );
}
