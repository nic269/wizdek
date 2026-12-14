"use client";

import {
  ActionButton,
  type ActionState,
  Button,
  Check,
  cn,
  Eye,
  EyeOff,
  Input,
} from "@repo/design-system";
import Link from "next/link";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";
import { QuietStop } from "./auth-errors";
import { passwordStrength } from "./password-strength";

/** Auth inputs and buttons are 40px with 14px text, as on the board. */
/** Auth fields are 44px on phones, the one form that keeps the touch size. */
const CONTROL =
  "h-10 rounded-[9px] px-3 text-sm max-sm:h-11 max-sm:rounded-[10px] max-sm:px-3.5";

/** A labelled auth field; `aside` sits at the label's right edge. */
export const AuthField = ({
  aside,
  children,
  hint,
  id,
  label,
}: {
  aside?: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  id: string;
  label: string;
}) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-center text-[13px] font-medium">
      <label htmlFor={id}>{label}</label>
      <span className="flex-1" />
      {aside}
    </div>
    {children}
    {hint ? (
      <span className="text-wz-fg-4 text-[12.5px]" id={`${id}-hint`}>
        {hint}
      </span>
    ) : null}
  </div>
);

export const AuthInput = ({
  className,
  invalid,
  ...props
}: ComponentProps<typeof Input> & { invalid?: boolean }) => (
  <Input
    aria-invalid={invalid || undefined}
    className={cn(CONTROL, className)}
    {...props}
  />
);

/** A password input with a button that shows or hides what was typed. */
export const PasswordInput = ({
  invalid,
  ...props
}: Omit<ComponentProps<typeof Input>, "type"> & { invalid?: boolean }) => {
  const [shown, setShown] = useState(false);
  return (
    <span className="relative block">
      <AuthInput
        className="pr-10"
        invalid={invalid ?? false}
        type={shown ? "text" : "password"}
        {...props}
      />
      <Button
        aria-label={shown ? "Hide password" : "Show password"}
        className="text-wz-fg-4 absolute top-1 right-1 size-8 rounded-[7px] max-sm:top-0.5 max-sm:right-0.5 max-sm:size-10 max-sm:rounded-[9px]"
        onClick={() => setShown((current) => !current)}
        size="icon-sm"
        type="button"
        variant="ghost"
      >
        {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    </span>
  );
};

const METER_COLORS = [
  "var(--wz-dim)",
  "var(--wz-red-2)",
  "var(--wz-amber)",
  "var(--wz-accent-2)",
  "var(--wz-green)",
] as const;

/** Four bars, a label and the three rules a new password must meet. */
export const StrengthMeter = ({ password }: { password: string }) => {
  const { label, rules, score } = passwordStrength(password);
  const color = METER_COLORS[score] ?? METER_COLORS[0];
  return (
    <div className="-mt-1.5 flex flex-col gap-2">
      <div aria-hidden="true" className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((bar) => (
          <span
            className="h-1 rounded-[2px] transition-colors"
            key={bar}
            style={{ background: bar <= score ? color : "var(--wz-active)" }}
          />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px]">
        <span
          aria-live="polite"
          className="font-medium"
          style={{ color: password ? color : "var(--wz-fg-4)" }}
        >
          {password ? label : "Password strength"}
        </span>
        <span className="flex-1" />
        {rules.map((rule) => (
          <span
            className={cn(
              "inline-flex items-center gap-1",
              rule.ok ? "text-wz-green-2" : "text-wz-fg-4"
            )}
            key={rule.label}
          >
            {rule.ok ? (
              <Check aria-hidden="true" className="size-3 stroke-[2.5]" />
            ) : (
              <span className="bg-wz-dim size-[5px] rounded-full" />
            )}
            {rule.label}
          </span>
        ))}
      </div>
    </div>
  );
};

/**
 * One auth request: idle, pending, then done while the page moves on. A
 * failure goes back to idle and is shown inline, as the board does, instead
 * of a toast. Throw `QuietStop` to stop without a message.
 */
export const useAuthAction = (run: () => Promise<unknown>) => {
  const [phase, setPhase] = useState<"idle" | "pending" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(run);
  latest.current = run;
  const trigger = useCallback(async () => {
    setError(null);
    setPhase("pending");
    try {
      await latest.current();
      setPhase("done");
    } catch (cause) {
      setPhase("idle");
      if (cause instanceof QuietStop) {
        return;
      }
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);
  const action: ActionState = {
    busy: phase !== "idle",
    pct: 0,
    phase,
    trigger,
  };
  return { action, error, setError };
};

/** The full-width 40px button of an auth screen, narrating its request. */
export const AuthSubmit = ({
  action,
  children,
  disabled = false,
  doneLabel,
  pendingLabel,
  variant = "default",
}: {
  action: ActionState;
  children: ReactNode;
  disabled?: boolean;
  doneLabel: string;
  pendingLabel: string;
  variant?: "default" | "secondary";
}) => (
  <ActionButton
    action={action}
    className="h-10 w-full rounded-[9px] text-sm font-medium max-sm:h-11 max-sm:rounded-[10px]"
    disabled={disabled || action.busy}
    doneLabel={doneLabel}
    pendingLabel={pendingLabel}
    variant={variant}
  >
    {children}
  </ActionButton>
);

/** A form that submits its auth action on Enter, as a button press would. */
export const AuthForm = ({
  action,
  children,
}: {
  action: ActionState;
  children: ReactNode;
}) => (
  <form
    className="flex flex-col gap-[22px]"
    noValidate
    onSubmit={(event) => {
      event.preventDefault();
      if (!action.busy) {
        action.trigger();
      }
    }}
  >
    {children}
    {/* The action button is never a submit button, so Enter in a field
        submits through this one. */}
    <button
      aria-hidden="true"
      className="sr-only"
      tabIndex={-1}
      type="submit"
    />
  </form>
);

const LINK =
  "text-wz-accent-2 hover:text-wz-accent-3 max-sm:inline-flex max-sm:min-h-8 max-sm:items-center";

export const AuthLink = ({
  children,
  className,
  href,
}: {
  children: ReactNode;
  className?: string;
  href: string;
}) => (
  <Link className={cn(LINK, className)} href={href}>
    {children}
  </Link>
);

/** The centred line under a form, such as "New to Wizdek? Create an account". */
export const AuthFootnote = ({ children }: { children: ReactNode }) => (
  <p className="text-wz-fg-4 m-0 text-center text-[13px]">{children}</p>
);

/** Ids for one form's fields. */
export const useFieldIds = () => {
  const base = useId();
  return (name: string) => `${base}-${name}`;
};
