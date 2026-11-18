"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, LogIn } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getAuthCallbackUrl } from "@/lib/supabase/config";

export default function LoginPage() {
  const router = useRouter();
  const { isDemoMode, profile, updateProfile } = useCalGym();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (password.length < 6) {
      setErrorMsg("Password must be at least 6 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (isDemoMode) {
        document.cookie =
          "calgym_demo_session=authenticated; path=/; max-age=2592000; SameSite=Lax";
        await updateProfile({ email: trimmedEmail });
        router.push(profile.onboarding_completed ? "/" : "/onboarding");
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (!data.user?.email_confirmed_at) {
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(
            "calgym_pending_verify_email",
            trimmedEmail
          );
        }
        router.push(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
        return;
      }

      router.push("/");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleOAuth = async () => {
    setErrorMsg(null);
    if (isDemoMode) {
      document.cookie =
        "calgym_demo_session=authenticated; path=/; max-age=2592000; SameSite=Lax";
      router.push(profile.onboarding_completed ? "/" : "/onboarding");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: getAuthCallbackUrl("/"),
      },
    });
    if (error) {
      setErrorMsg(error.message);
    }
  };

  const handleDemoQuickStart = async () => {
    document.cookie =
      "calgym_demo_session=authenticated; path=/; max-age=2592000; SameSite=Lax";
    router.push(profile.onboarding_completed ? "/" : "/onboarding");
  };

  return (
    <Card className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Sign in to CalGym
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Log your daily meals, AI photo macros, and strength or cardio sessions.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--status-danger)] bg-[var(--status-danger-bg)] p-3 text-xs font-medium text-[var(--status-danger)] flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleEmailSignIn} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="login-email">Email Address</Label>
          <Input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={isSubmitting}
        >
          <LogIn className="h-4 w-4" aria-hidden="true" />
          <span>{isSubmitting ? "Signing in..." : "Sign In with Email"}</span>
        </Button>
      </form>

      <div className="space-y-2.5 pt-2 border-t border-[var(--border-default)]">
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={handleGoogleOAuth}
        >
          <span>Continue with Google OAuth</span>
        </Button>

        {isDemoMode && (
          <div className="rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-muted)] p-3.5 space-y-2">
            <div className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--accent-text)] mt-0.5"
                aria-hidden="true"
              />
              <span>
                Local Demo Mode is active because Supabase environment variables are not set in .env.local.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              onClick={handleDemoQuickStart}
            >
              <span>Enter Local Demo Workspace</span>
            </Button>
          </div>
        )}
      </div>

      <p className="text-center text-xs text-[var(--text-secondary)]">
        Need an account?{" "}
        <Link
          href="/signup"
          className="font-semibold text-[var(--accent-text)] underline py-2 px-1 inline-block"
        >
          Create a CalGym account
        </Link>
      </p>
    </Card>
  );
}
