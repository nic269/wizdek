"use client";
import {
  cn,
  Input,
  Lock,
  notifyAction,
  TriangleAlert,
} from "@repo/design-system";
import { Checkbox } from "@repo/design-system/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldLabel,
} from "@repo/design-system/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@repo/design-system/components/ui/select";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useId } from "react";
import { managementHref } from "../lib/navigation";

/** A board card: a titled section with its description and an action. */
export function Panel({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
}: {
  bodyClassName?: string | undefined;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
}) {
  const headingId = useId();
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn(
        "border-wz-line-2 bg-wz-panel flex min-w-0 flex-col gap-3.5 rounded-[12px] border",
        className
      )}
    >
      {title || description || action ? (
        <div className="flex items-start gap-2.5 px-[18px] pt-[18px] max-sm:flex-wrap">
          {/* On phones a wide action drops under the title instead of squeezing it. */}
          <div className="flex min-w-0 flex-1 flex-col gap-1 max-sm:min-w-48">
            {title ? (
              <h2 className="m-0 text-[15px] font-semibold" id={headingId}>
                {title}
              </h2>
            ) : null}
            {description ? (
              <p className="text-wz-fg-3 m-0 text-[13px]">{description}</p>
            ) : null}
          </div>
          {action ? <div className="flex-none">{action}</div> : null}
        </div>
      ) : null}
      <div
        className={cn(
          "flex min-w-0 flex-col gap-3.5 px-[18px] pb-[18px]",
          !(title || description || action) && "pt-[18px]",
          bodyClassName
        )}
      >
        {children}
      </div>
    </section>
  );
}

export function FormField({
  id,
  label,
  description,
  children,
  className,
}: {
  id?: string | undefined;
  label: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string | undefined;
}) {
  return (
    <Field className={cn("gap-1.5", className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {children}
      {description ? (
        <FieldDescription className="text-[12px]">
          {description}
        </FieldDescription>
      ) : null}
    </Field>
  );
}

export function TextField({
  id,
  label,
  description,
  ...props
}: ComponentProps<typeof Input> & {
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <FormField description={description} id={id} label={label}>
      <Input id={id} {...props} />
    </FormField>
  );
}

export function CheckboxField({
  id,
  label,
  description,
  className,
  ...props
}: ComponentProps<typeof Checkbox> & {
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <Field className={cn("gap-1.5", className)} orientation="horizontal">
      <Checkbox id={id} {...props} />
      <div className="flex flex-col gap-0.5">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {description ? (
          <FieldDescription className="text-[12px]">
            {description}
          </FieldDescription>
        ) : null}
      </div>
    </Field>
  );
}

export interface Choice {
  label: string;
  value: string;
}

export function ChoiceSelect({
  id,
  label,
  value,
  onValueChange,
  choices,
  placeholder,
  className,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onValueChange: (value: string) => void;
  choices: readonly Choice[];
  placeholder?: string;
  className?: string | undefined;
}) {
  return (
    <FormField className={className} id={id} label={label}>
      <Select
        items={choices}
        onValueChange={(next) => next !== null && onValueChange(next)}
        value={value || null}
      >
        <SelectTrigger className="w-full" id={id}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {choices.map((choice) => (
              <SelectItem key={choice.value} value={choice.value}>
                {choice.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </FormField>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  return (
    <div
      className="text-wz-fg-2 flex items-start gap-2.5 rounded-[10px] border border-[color-mix(in_srgb,var(--wz-red)_35%,transparent)] bg-[color-mix(in_srgb,var(--wz-red)_8%,transparent)] px-3 py-2.5 text-[13px] break-words"
      role="alert"
    >
      <TriangleAlert
        aria-hidden="true"
        className="text-wz-red-2 mt-0.5 size-4 flex-none"
      />
      <span className="min-w-0">{message}</span>
    </div>
  );
}

/** Only for explicit refresh/retry controls. React Query callers enable throwOnError. */
export function refreshView(request: Promise<unknown>, label: string) {
  return notifyAction(request, {
    error: () => `Could not refresh ${label}`,
    loading: `Refreshing ${label}…`,
    success: `Refreshed ${label}`,
  }).catch(() => undefined);
}

const RUN_STATUS: Record<
  string,
  { label: string; tone: string; text: string }
> = {
  CANCELLED: {
    label: "Cancelled",
    text: "text-wz-fg-3",
    tone: "var(--wz-dim)",
  },
  COMPLETED: {
    label: "Completed",
    text: "text-wz-green-4",
    tone: "var(--wz-green)",
  },
  COMPLETED_WITH_ERRORS: {
    label: "Completed with errors",
    text: "text-wz-amber-2",
    tone: "var(--wz-amber)",
  },
  FAILED: { label: "Failed", text: "text-wz-red-3", tone: "var(--wz-red)" },
  RUNNING: {
    label: "Running",
    text: "text-wz-accent-3",
    tone: "var(--wz-accent)",
  },
};

/** A workflow run's status, coloured as on the board. */
export function RunStatusPill({
  status,
}: {
  status: string | null | undefined;
}) {
  const key = (status ?? "UNKNOWN").toUpperCase();
  const look = RUN_STATUS[key] ?? {
    label: key.charAt(0) + key.slice(1).toLowerCase().replaceAll("_", " "),
    text: "text-wz-fg-3",
    tone: "var(--wz-dim)",
  };
  return (
    <span
      className={cn(
        "inline-flex h-5 flex-none items-center gap-[5px] rounded-full px-[7px] text-[11px] font-medium whitespace-nowrap",
        look.text
      )}
      style={{
        background: `color-mix(in srgb, ${look.tone} ${key === "RUNNING" ? 12 : 10}%, transparent)`,
      }}
    >
      {key === "RUNNING" ? (
        <span
          aria-hidden="true"
          className="wz-pulse bg-wz-accent size-1.5 rounded-full"
        />
      ) : null}
      {look.label}
    </span>
  );
}

/** Shown under a change that needs Allow writes, with a link to turn it on. */
export function WritesNote({ profileId }: { profileId: string }) {
  return (
    <div className="text-wz-amber-2 flex items-center gap-2 text-[12.5px]">
      <Lock aria-hidden="true" className="size-[13px] flex-none" />
      <span>
        Enable Allow writes for this connection in{" "}
        <Link
          className="text-wz-accent-2 hover:text-wz-accent-3 no-underline"
          href={managementHref("settings", profileId)}
        >
          OMS Management Settings
        </Link>
        .
      </span>
    </div>
  );
}
