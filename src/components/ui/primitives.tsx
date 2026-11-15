"use client";

import React, { useEffect, useRef } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      type = "button",
      children,
      ...props
    },
    ref
  ) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] border border-transparent font-medium",
      secondary:
        "bg-[var(--bg-muted)] text-[var(--text-primary)] hover:bg-[var(--border-default)] border border-[var(--border-strong)] font-medium",
      outline:
        "bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-muted)] border border-[var(--border-strong)] font-medium",
      ghost:
        "bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-muted)] border border-transparent font-medium",
      danger:
        "bg-[var(--status-danger)] text-white hover:opacity-90 border border-transparent font-medium",
    };

    // R-03: Minimum 44px height on interactive controls for reliable mobile thumb tap targets
    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "min-h-[44px] px-3 py-2 text-xs rounded-md",
      md: "min-h-[44px] px-4 py-2.5 text-sm rounded-md",
      lg: "min-h-[48px] px-5 py-3 text-base rounded-md",
    };

    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-2 transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-150 ease-out enabled:active:scale-[0.97] disabled:opacity-50",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, disabled, ...props }, ref) => {
  const innerRef = useRef<HTMLInputElement | null>(null);

  const setRefs = (node: HTMLInputElement | null) => {
    innerRef.current = node;
    if (typeof ref === "function") {
      ref(node);
    } else if (ref) {
      ref.current = node;
    }
  };

  if (type === "number") {
    const handleStep = (direction: 1 | -1) => {
      const el = innerRef.current;
      if (!el || el.disabled) return;
      try {
        if (direction === 1) {
          el.stepUp();
        } else {
          el.stepDown();
        }
      } catch {
        const current = Number(el.value) || 0;
        const stepAttr = Number(el.step);
        const delta =
          Number.isFinite(stepAttr) && stepAttr > 0 ? stepAttr : 1;
        el.value = String(current + direction * delta);
      }
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      )?.set;
      setter?.call(el, el.value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    return (
      <div className="relative flex w-full items-stretch">
        <input
          ref={setRefs}
          type="number"
          disabled={disabled}
          className={cn(
            "w-full min-h-[44px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] pl-3 pr-9 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
            className
          )}
          {...props}
        />
        <div className="absolute right-[1px] top-[1px] bottom-[1px] flex w-7 flex-col overflow-hidden rounded-r-[5px] border-l border-[var(--border-default)] bg-[var(--bg-muted)]">
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Increase value"
            onClick={() => handleStep(1)}
            className="flex flex-1 items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--accent-primary)] hover:text-white active:opacity-80 transition-colors disabled:opacity-40"
          >
            <ChevronUp className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            aria-label="Decrease value"
            onClick={() => handleStep(-1)}
            className="flex flex-1 items-center justify-center border-t border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--accent-primary)] hover:text-white active:opacity-80 transition-colors disabled:opacity-40"
          >
            <ChevronDown className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <input
      ref={setRefs}
      type={type}
      disabled={disabled}
      className={cn(
        "w-full min-h-[44px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-[border-color,box-shadow] duration-150 enabled:hover:border-[var(--text-secondary)] focus:border-[var(--accent-primary)] disabled:opacity-50",
        className
      )}
      {...props}
    />
  );
});
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => {
  return (
    <select
      ref={ref}
      className={cn(
        "w-full min-h-[44px] rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] transition-[border-color,box-shadow] duration-150 enabled:hover:border-[var(--text-secondary)] focus:border-[var(--accent-primary)] disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
});
Select.displayName = "Select";

export function Label({
  className,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "block text-xs font-semibold tracking-wide text-[var(--text-primary)] mb-1.5",
        className
      )}
      {...props}
    >
      {children}
    </label>
  );
}

export function Card({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 sm:p-5 shadow-[var(--shadow-card)] transition-[box-shadow,border-color] duration-200",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function StatusTag({
  tone = "neutral",
  children,
  className,
}: {
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
  children: React.ReactNode;
  className?: string;
}) {
  const tones = {
    neutral:
      "bg-[var(--bg-muted)] text-[var(--text-primary)] border-[var(--border-strong)]",
    accent:
      "bg-[var(--accent-subtle)] text-[var(--accent-subtle-text)] border-[var(--accent-primary)]",
    success:
      "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success)]",
    warning:
      "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning)]",
    danger:
      "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger)]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-semibold border tabular-nums",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function ModalDialog({
  isOpen,
  onClose,
  title,
  description,
  children,
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-0 sm:p-4 animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-dialog-title"
    >
      <div className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-t-lg sm:rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-[var(--shadow-overlay)] animate-sheet-up">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-default)] pb-3 mb-4">
          <div>
            <h2
              id="modal-dialog-title"
              className="text-base sm:text-lg font-bold text-[var(--text-primary)]"
            >
              {title}
            </h2>
            {description && (
              <p className="hidden sm:block mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
                {description}
              </p>
            )}
          </div>
          <Button
            ref={closeButtonRef}
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </Button>
        </div>
        {children}
      </div>
    </div>
  );
}
