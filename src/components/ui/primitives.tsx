"use client";

import React, {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

const emptySubscribe = () => () => {};
import { createPortal, flushSync } from "react-dom";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  Search,
  X,
} from "lucide-react";

export type NavDirection = "forward" | "backward";

interface ViewTransitionDocument {
  startViewTransition?: (callbackOptions: {
    update: () => void;
    types?: string[];
  }) => unknown;
}

/**
 * Triggers a typed View Transition when supported, passing whether a View Transition ran to the DOM updater.
 */
export function startDirectionalViewTransition(
  direction: NavDirection,
  updateDom: (usedViewTransition: boolean) => void
): void {
  if (typeof document !== "undefined") {
    const doc = document as unknown as ViewTransitionDocument;
    const supportsTypedVt =
      typeof doc.startViewTransition === "function" &&
      typeof CSS !== "undefined" &&
      CSS.supports("selector(:active-view-transition-type(forward))");
    if (supportsTypedVt && doc.startViewTransition) {
      doc.startViewTransition({
        update: () => {
          flushSync(() => updateDom(true));
        },
        types: [direction],
      });
      return;
    }
  }
  updateDom(false);
}

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function updatePressCoordinates(e: React.PointerEvent<HTMLElement>): void {
  const rect = e.currentTarget.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    const xPct = Math.max(
      0,
      Math.min(100, ((e.clientX - rect.left) / rect.width) * 100)
    );
    const yPct = Math.max(
      0,
      Math.min(100, ((e.clientY - rect.top) / rect.height) * 100)
    );
    e.currentTarget.style.setProperty("--press-x", `${xPct.toFixed(1)}%`);
    e.currentTarget.style.setProperty("--press-y", `${yPct.toFixed(1)}%`);
  }
}

interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "primary"
    | "secondary"
    | "outline"
    | "ghost"
    | "danger"
    | "danger-ghost";
  size?: "sm" | "md" | "lg" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = "primary",
      size = "md",
      type = "button",
      onPointerDown,
      children,
      ...props
    },
    ref
  ) => {
    const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      updatePressCoordinates(e);
      onPointerDown?.(e);
    };

    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "ui-btn-primary bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-hover)] border border-transparent",
      secondary:
        "bg-[var(--bg-muted)] text-[var(--text-primary)] hover:bg-[var(--border-default)] border border-[var(--border-strong)]",
      outline:
        "bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-muted)] border border-[var(--border-strong)]",
      ghost:
        "bg-transparent text-[var(--text-primary)] hover:bg-[var(--bg-muted)] border border-transparent",
      danger:
        "bg-[var(--status-danger-fill)] text-white hover:opacity-90 border border-transparent",
      "danger-ghost":
        "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] border border-transparent",
    };

    // R-03: Minimum 44px height on interactive controls for reliable mobile thumb tap targets
    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "min-h-[44px] px-3.5 py-2 text-xs rounded-full",
      md: "min-h-[44px] px-4 py-2.5 text-sm rounded-full",
      lg: "min-h-[48px] px-5 py-3 text-base rounded-full",
      icon: "h-11 w-11 min-h-[44px] min-w-[44px] p-0 rounded-full shrink-0",
    };

    return (
      <button
        ref={ref}
        type={type}
        onPointerDown={handlePointerDown}
        className={cn(
          "ui-btn inline-flex items-center justify-center gap-2 whitespace-nowrap select-none font-semibold disabled:opacity-50",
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
>(({ className, type, disabled, inputMode, step, ...props }, ref) => {
  const resolvedInputMode =
    inputMode ??
    (type === "number"
      ? step !== undefined && String(step).includes(".")
        ? "decimal"
        : "numeric"
      : undefined);

  return (
    <input
      ref={ref}
      type={type}
      inputMode={resolvedInputMode}
      step={step}
      disabled={disabled}
      className={cn(
        "w-full min-h-[44px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] transition-[border-color,box-shadow] duration-150 enabled:hover:border-[var(--text-secondary)] focus:border-[var(--accent-primary)] disabled:opacity-50",
        type === "number" &&
          "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
        className
      )}
      {...props}
    />
  );
});
Input.displayName = "Input";

const SIMPLE_OPTION_SUBTITLES: Record<string, string> = {
  breakfast: "Morning meal slot",
  lunch: "Midday meal slot",
  dinner: "Evening meal slot",
  snack: "Between-meal snacks",
  all: "Show every movement",
  chest: "Strength muscle group",
  back: "Strength muscle group",
  shoulders: "Strength muscle group",
  biceps: "Strength muscle group",
  triceps: "Strength muscle group",
  legs: "Strength muscle group",
  core: "Strength muscle group",
  cardio: "Endurance & conditioning",
};

/** Splits an option label into a bold title and muted subtitle for the modal picker. */
export function parseSelectOptionLabel(
  rawLabel: string,
  value: string,
  explicitSubtitle?: string
): { title: string; subtitle: string } {
  const trimmedLabel = rawLabel.trim();
  const trimmedExplicit = explicitSubtitle?.trim();
  if (trimmedExplicit) {
    return {
      title: trimmedLabel || value,
      subtitle: trimmedExplicit,
    };
  }

  const parenMatch = trimmedLabel.match(/^(.+?)\s*\(([^()]+)\)$/);
  if (parenMatch) {
    return {
      title: parenMatch[1].trim(),
      subtitle: parenMatch[2].trim(),
    };
  }

  const key = (value || trimmedLabel).trim().toLowerCase();
  return {
    title: trimmedLabel || value,
    subtitle: SIMPLE_OPTION_SUBTITLES[key] ?? "",
  };
}

interface ParsedSelectOption {
  value: string;
  rawLabel: string;
  title: string;
  subtitle: string;
  disabled: boolean;
}

function extractNodeText(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") {
    return "";
  }
  if (typeof node === "string" || typeof node === "number") {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractNodeText).join("");
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
}

function extractSelectOptions(children: React.ReactNode): ParsedSelectOption[] {
  const result: ParsedSelectOption[] = [];
  const visit = (nodes: React.ReactNode) => {
    React.Children.forEach(nodes, (child) => {
      if (!React.isValidElement(child)) return;
      if (child.type === React.Fragment) {
        const fragProps = child.props as { children?: React.ReactNode };
        visit(fragProps.children);
        return;
      }
      if (child.type === "option") {
        const optProps =
          child.props as React.OptionHTMLAttributes<HTMLOptionElement> & {
            "data-subtitle"?: string;
          };
        const rawLabel = extractNodeText(optProps.children);
        const optValue =
          optProps.value !== undefined ? String(optProps.value) : rawLabel;
        const { title, subtitle } = parseSelectOptionLabel(
          rawLabel,
          optValue,
          optProps["data-subtitle"]
        );
        result.push({
          value: optValue,
          rawLabel: rawLabel.trim() || optValue,
          title,
          subtitle,
          disabled: Boolean(optProps.disabled),
        });
      }
    });
  };
  visit(children);
  return result;
}

function resolveSelectModalTitle(id?: string, ariaLabel?: string): string {
  const cleanAria = ariaLabel?.trim();
  if (cleanAria) return cleanAria;
  if (id && typeof document !== "undefined") {
    const escapeId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(id)
        : id.replace(/"/g, '\\"');
    const labelEl = document.querySelector(`label[for="${escapeId}"]`);
    const rawText = labelEl?.textContent?.trim().replace(/:+$/, "").trim();
    if (rawText) {
      const lower = rawText.toLowerCase();
      if (lower === "log into") return "Select Meal Slot";
      if (lower.startsWith("select ") || lower.startsWith("filter ")) {
        return rawText;
      }
      return `Select ${rawText}`;
    }
  }
  return "Select Option";
}

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(
  (
    {
      className,
      children,
      id,
      value,
      defaultValue,
      disabled,
      onChange,
      "aria-label": ariaLabel,
      "aria-labelledby": ariaLabelledBy,
      "aria-describedby": ariaDescribedBy,
      ...props
    },
    ref
  ) => {
    const innerRef = useRef<HTMLSelectElement | null>(null);
    const options = useMemo(() => extractSelectOptions(children), [children]);
    const isControlled = value !== undefined;
    const [internalValue, setInternalValue] = useState<string>(() => {
      if (defaultValue !== undefined && defaultValue !== null) {
        return String(defaultValue);
      }
      return options[0]?.value ?? "";
    });
    const [isOpen, setIsOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const [modalTitle, setModalTitle] = useState("Select Option");
    const canPortal = useSyncExternalStore(
      emptySubscribe,
      () => true,
      () => false
    );

    const setRefs = (node: HTMLSelectElement | null) => {
      innerRef.current = node;
      if (typeof ref === "function") {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    };

    // Intercept direct DOM `.value = ...` writes from react-hook-form reset()/setValue().
    useEffect(() => {
      const el = innerRef.current;
      if (!el || typeof window === "undefined") return;

      const protoDesc = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        "value"
      );
      if (!protoDesc?.get || !protoDesc?.set) return;

      if (!isControlled) {
        const currentDomValue = String(protoDesc.get.call(el) ?? "");
        if (currentDomValue !== "") {
          setInternalValue(currentDomValue);
        }
      }

      Object.defineProperty(el, "value", {
        configurable: true,
        enumerable: protoDesc.enumerable ?? true,
        get() {
          return protoDesc.get!.call(this);
        },
        set(nextVal: unknown) {
          protoDesc.set!.call(this, nextVal);
          if (!isControlled) {
            const strVal = String(protoDesc.get!.call(this) ?? "");
            setInternalValue(strVal);
          }
        },
      });

      return () => {
        delete (el as unknown as Record<string, unknown>).value;
      };
    }, [isControlled]);

    useEffect(() => {
      if (isControlled) return;
      const el = innerRef.current;
      if (!el) return;
      const domVal = el.value;
      if (domVal && domVal !== internalValue) {
        setInternalValue(domVal);
      }
    }, [options, isControlled, internalValue]);

    const selectedValue = isControlled ? String(value) : internalValue;
    const selectedOption =
      options.find((opt) => opt.value === selectedValue) ?? options[0];

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const filteredOptions = normalizedQuery
      ? options.filter(
          (opt) =>
            opt.title.toLowerCase().includes(normalizedQuery) ||
            opt.subtitle.toLowerCase().includes(normalizedQuery) ||
            opt.rawLabel.toLowerCase().includes(normalizedQuery)
        )
      : options;

    const handleOpen = () => {
      if (disabled) return;
      setModalTitle(resolveSelectModalTitle(id, ariaLabel));
      setSearchQuery("");
      setIsOpen(true);
    };

    const handleClose = () => {
      setIsOpen(false);
    };

    const handleChooseOption = (nextValue: string) => {
      const el = innerRef.current;
      if (el && typeof window !== "undefined") {
        const protoDesc = Object.getOwnPropertyDescriptor(
          window.HTMLSelectElement.prototype,
          "value"
        );
        const currentVal = String(protoDesc?.get?.call(el) ?? el.value ?? "");
        if (currentVal !== nextValue) {
          protoDesc?.set?.call(el, nextValue);
          if (!isControlled) {
            setInternalValue(nextValue);
          }
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }
      }
      setIsOpen(false);
    };

    const hasExplicitWidth = /\bw-/.test(className ?? "");

    return (
      <>
        <select
          ref={setRefs}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            if (!isControlled) {
              setInternalValue(e.target.value);
            }
            onChange?.(e);
          }}
          className="sr-only"
          {...props}
        >
          {children}
        </select>

        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          onPointerDown={updatePressCoordinates}
          onClick={handleOpen}
          className={cn(
            "ui-btn min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-left text-base sm:text-sm font-medium text-[var(--text-primary)] enabled:hover:border-[var(--text-secondary)] focus-visible:border-[var(--accent-primary)] disabled:opacity-50",
            !hasExplicitWidth && "w-full",
            className
          )}
        >
          <span className="truncate">
            {selectedOption?.rawLabel ?? "Select..."}
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-200",
              isOpen && "rotate-180"
            )}
            aria-hidden="true"
          />
        </button>

        {canPortal &&
          createPortal(
            <ModalDialog
              isOpen={isOpen}
              onClose={handleClose}
              title={modalTitle}
            >
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Search
                    className="h-4 w-4 shrink-0 text-[var(--text-secondary)]"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label={`Filter ${modalTitle}`}
                    placeholder="Filter options..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        const firstEnabled = filteredOptions.find(
                          (o) => !o.disabled
                        );
                        if (firstEnabled) {
                          handleChooseOption(firstEnabled.value);
                        }
                      }
                    }}
                  />
                </div>

                <ul
                  role="listbox"
                  aria-label={modalTitle}
                  className="max-h-72 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-2xl"
                >
                  {filteredOptions.length === 0 ? (
                    <li className="p-4 text-center text-xs text-[var(--text-secondary)]">
                      No matching options found.
                    </li>
                  ) : (
                    filteredOptions.map((opt, idx) => {
                      const isSelected = opt.value === selectedValue;
                      return (
                        <li
                          key={`${opt.value}-${idx}`}
                          role="option"
                          aria-selected={isSelected}
                          aria-disabled={opt.disabled || undefined}
                          onClick={(e) => {
                            if (opt.disabled) return;
                            if (
                              e.target instanceof HTMLElement &&
                              e.target.closest("button")
                            ) {
                              return;
                            }
                            handleChooseOption(opt.value);
                          }}
                          className={cn(
                            "p-2.5 flex items-center justify-between gap-2 transition-colors",
                            opt.disabled
                              ? "opacity-50 cursor-not-allowed"
                              : "cursor-pointer hover:bg-[var(--bg-muted)]",
                            isSelected && "bg-[var(--bg-muted)]/60"
                          )}
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {opt.title}
                            </div>
                            {opt.subtitle && (
                              <div className="text-xs text-[var(--text-secondary)] tabular-nums truncate">
                                {opt.subtitle}
                              </div>
                            )}
                          </div>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={opt.disabled}
                            onClick={() => handleChooseOption(opt.value)}
                            className="shrink-0"
                          >
                            {isSelected ? (
                              <>
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Selected</span>
                              </>
                            ) : (
                              <span>Select</span>
                            )}
                          </Button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </div>
            </ModalDialog>,
            document.body
          )}
      </>
    );
  }
);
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
        "rounded-3xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 sm:p-5",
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
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border tabular-nums",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

let supportsDisplayTransitionCache: boolean | undefined;

function canTransitionDisplay(): boolean {
  if (supportsDisplayTransitionCache !== undefined) {
    return supportsDisplayTransitionCache;
  }
  if (
    typeof window === "undefined" ||
    !window.CSS?.supports?.("transition-behavior", "allow-discrete") ||
    !document.body
  ) {
    return false;
  }
  const probe = document.createElement("div");
  // Intentional shorthand: browsers without allow-discrete drop the rule so display: none applies immediately.
  probe.style.cssText =
    "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  const initialDisplay = getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransitionCache =
    initialDisplay === "block" && getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.CSS?.supports?.("overlay", "auto")) && canTransitionDisplay()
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
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  const [isRendered, setIsRendered] = useState(isOpen);
  const isProgrammaticCloseRef = useRef(false);
  if (isOpen && !isRendered) {
    setIsRendered(true);
  }
  const shouldRender = isOpen || isRendered;

  useEffect(() => {
    if (!shouldRender) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    let cancelled = false;
    let closeTimeoutId: ReturnType<typeof setTimeout> | undefined;

    const handleCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };

    const handleClose = () => {
      dialog.returnValue = "";
      if (isProgrammaticCloseRef.current) {
        isProgrammaticCloseRef.current = false;
        return;
      }
      onCloseRef.current();
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);

    if (isOpen) {
      dialog.removeAttribute("data-closing");
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
      }
    } else {
      const closeTopLayer = async () => {
        if (!dialog.open) {
          setIsRendered(false);
          return;
        }

        if (supportsTopLayerExit()) {
          if (typeof dialog.close === "function") {
            isProgrammaticCloseRef.current = true;
            dialog.close();
          } else {
            dialog.removeAttribute("open");
          }
        } else {
          dialog.setAttribute("data-closing", "");
        }

        const finiteAnimations =
          typeof dialog.getAnimations === "function"
            ? dialog
                .getAnimations({ subtree: true })
                .filter(
                  (anim) =>
                    anim.effect?.getComputedTiming?.().iterations !== Infinity
                )
            : [];

        if (finiteAnimations.length > 0) {
          await Promise.race([
            Promise.allSettled(finiteAnimations.map((a) => a.finished)),
            new Promise<void>((resolve) => {
              closeTimeoutId = setTimeout(resolve, 450);
            }),
          ]);
        }

        if (cancelled) return;
        dialog.removeAttribute("data-closing");
        if (dialog.open) {
          if (typeof dialog.close === "function") {
            isProgrammaticCloseRef.current = true;
            dialog.close();
          } else {
            dialog.removeAttribute("open");
          }
        }
        setIsRendered(false);
      };

      void closeTopLayer();
    }

    return () => {
      cancelled = true;
      if (closeTimeoutId !== undefined) {
        clearTimeout(closeTimeoutId);
      }
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
    };
  }, [isOpen, shouldRender]);

  useEffect(() => {
    if (!shouldRender) return;
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open && typeof dialog.close === "function") {
        isProgrammaticCloseRef.current = true;
        dialog.close();
      }
    };
  }, [shouldRender]);

  if (!shouldRender) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      className="ui-modal m-auto w-[calc(100%-1.5rem)] sm:w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-3xl border border-[var(--glass-modal-border)] bg-[var(--glass-modal-bg)] p-4 sm:p-6 text-[var(--text-primary)] open:flex open:flex-col"
    >
      <div className="flex items-start justify-between gap-4 border-b border-[var(--border-default)] pb-3 mb-4">
        <div>
          <h2
            id={titleId}
            className="text-base sm:text-lg font-bold text-[var(--text-primary)]"
          >
            {title}
          </h2>
          {description && (
            <p
              id={descId}
              className="hidden sm:block mt-1 text-xs sm:text-sm text-[var(--text-secondary)]"
            >
              {description}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          size="icon"
          onClick={onClose}
          aria-label="Close dialog"
          title="Close"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
      {children}
    </dialog>
  );
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  isBusy = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  isBusy?: boolean;
}) {
  return (
    <ModalDialog isOpen={isOpen} onClose={onClose} title={title}>
      <div className="space-y-4">
        <p className="text-sm text-[var(--text-secondary)]">{message}</p>
        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <Button
            type="button"
            variant="outline"
            className="w-full"
            autoFocus={tone === "danger"}
            disabled={isBusy}
            onClick={onClose}
          >
            <span>{cancelLabel}</span>
          </Button>
          <Button
            type="button"
            variant={tone === "danger" ? "danger" : "primary"}
            className="w-full"
            disabled={isBusy}
            onClick={() => void onConfirm()}
          >
            <span>{confirmLabel}</span>
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}

export function FeedbackBanner({
  tone,
  text,
  onDismiss,
}: {
  tone: "error" | "success" | "info";
  text: string;
  onDismiss: () => void;
}) {
  const toneClass =
    tone === "error"
      ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
      : tone === "success"
        ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
        : "border-[var(--border-strong)] bg-[var(--bg-muted)] text-[var(--text-primary)]";

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`ui-popup-enter rounded-2xl border p-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${toneClass}`}
    >
      <div className="flex items-start gap-2">
        {tone === "error" ? (
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <span>{text}</span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="ui-btn rounded-full px-3 py-1 text-xs font-semibold hover:bg-[var(--bg-surface)]/40 shrink-0"
      >
        Dismiss
      </button>
    </div>
  );
}

export function MacroProgressRow({
  macros,
}: {
  macros: Array<{
    label: string;
    shortLabel?: string;
    current: number;
    target: number;
  }>;
}) {
  return (
    <div className="grid grid-cols-3 divide-x divide-[var(--border-default)] border-t border-[var(--border-default)] pt-3">
      {macros.map((macro) => {
        const pct =
          macro.target > 0
            ? Math.min(100, Math.round((macro.current / macro.target) * 100))
            : 0;
        return (
          <div
            key={macro.label}
            className="px-2 sm:px-3 first:pl-0 last:pr-0 space-y-1.5 tabular-nums"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between text-[11px] sm:text-xs gap-0.5">
              <span className="font-bold text-[var(--text-primary)]">
                {macro.shortLabel ? (
                  <>
                    <span className="sm:hidden">{macro.shortLabel}</span>
                    <span className="hidden sm:inline">{macro.label}</span>
                  </>
                ) : (
                  macro.label
                )}
              </span>
              <span className="text-[var(--text-secondary)]">
                <strong className="text-[var(--text-primary)]">
                  {macro.current.toFixed(1)}g
                </strong>{" "}
                / {macro.target}g
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[var(--bg-muted)] overflow-hidden border border-[var(--border-default)]">
              <div
                className="progress-fill h-full rounded-full bg-[var(--accent-primary)]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
