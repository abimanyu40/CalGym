"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, UserPlus } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui/primitives";
import { useCalGym } from "@/lib/store";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { getAuthCallbackUrl } from "@/lib/supabase/config";

export default function SignupPage() {
  const router = useRouter();
  const { isDemoMode, updateProfile } = useCalGym();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setErrorMsg("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setErrorMsg("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("calgym_pending_verify_email", trimmedEmail);
      }

      if (isDemoMode) {
        document.cookie =
          "calgym_demo_session=unverified; path=/; max-age=2592000; SameSite=Lax";
        await updateProfile({
          email: trimmedEmail,
          onboarding_completed: false,
        });
        router.push(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
        return;
      }

      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo: getAuthCallbackUrl("/onboarding"),
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      router.push(`/verify-email?email=${encodeURIComponent(trimmedEmail)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Create your CalGym account
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Email confirmation is required before accessing AI meal scanning and workout logs.
        </p>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-[var(--status-danger)] bg-[var(--status-danger-bg)] p-3 text-xs font-medium text-[var(--status-danger)] flex items-start gap-2"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form onSubmit={handleSignup} className="space-y-4" noValidate>
        <div>
          <Label htmlFor="signup-email">Email Address</Label>
          <Input
            id="signup-email"
            type="email"
            autoComplete="email"
            placeholder="email@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div>
          <Label htmlFor="signup-password">Password (minimum 8 characters)</Label>
          <Input
            id="signup-password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </div>

        <div>
          <Label htmlFor="signup-confirm">Confirm Password</Label>
          <Input
            id="signup-confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          className="w-full"
          disabled={isSubmitting}
        >
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          <span>
            {isSubmitting ? "Creating account..." : "Create Account & Send Confirmation"}
          </span>
        </Button>
      </form>

      <p className="text-center text-xs text-[var(--text-secondary)]">
        Already registered?{" "}
        <Link
          href="/login"
          className="font-semibold text-[var(--accent-primary)] underline py-2 px-1 inline-block"
        >
          Sign in to existing account
        </Link>
      </p>
    </Card>
  );
}
