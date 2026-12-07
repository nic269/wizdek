"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { Button, cn, Input, LoaderCircle, toast } from "@repo/design-system";
import {
  RadioGroup,
  RadioGroupItem,
} from "@repo/design-system/components/ui/radio-group";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import {
  ENTRY_FILES,
  FUNCTION_LIMITS,
  FUNCTION_RUNTIMES,
  type FunctionRuntime,
  RUNTIME_LABELS,
} from "@repo/functions/definition";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useState } from "react";

const nameProblem = (name: string, existing: readonly string[]) => {
  if (!name) {
    return "Enter a name.";
  }
  return existing.includes(name) ? `${name} already exists.` : null;
};

/** Asks for a name and runtime, creates the function and opens it. */
export function NewFunctionDrawer({
  existingNames,
  onOpenChange,
  open,
  organizationId,
}: {
  /** Names already taken in the organization. */
  existingNames: readonly string[];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  organizationId: string | null;
}) {
  const router = useRouter();
  const nameId = useId();
  const [name, setName] = useState("");
  const [runtime, setRuntime] = useState<FunctionRuntime>("NODE");
  const [tried, setTried] = useState(false);
  const [isPending, setIsPending] = useState(false);

  useEffect(() => {
    if (open) {
      setName("");
      setRuntime("NODE");
      setTried(false);
      setIsPending(false);
    }
  }, [open]);

  const problem = nameProblem(name.trim(), existingNames);
  const showProblem = tried && problem !== null;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTried(true);
    if (!organizationId || problem || isPending) {
      return;
    }
    setIsPending(true);
    try {
      const { data } = await apiClient.functions.create({
        name: name.trim(),
        organizationId,
        runtime,
      });
      router.push(`/functions/${data.id}`);
    } catch (cause) {
      toast.error("Couldn't create the function", {
        description: getApiErrorMessage(cause, "Try again."),
      });
      setIsPending(false);
    }
  };

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(480px,calc(100%-16px))]"
        side="right"
      >
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={submit}>
          <SheetHeader>
            <SheetTitle>New function</SheetTitle>
            <SheetDescription>
              It opens in the editor with a starter main function.
            </SheetDescription>
          </SheetHeader>
          <SheetBody>
            <div className="flex flex-col gap-1.5">
              <label className="text-[13px] font-medium" htmlFor={nameId}>
                Name
              </label>
              <Input
                aria-describedby={`${nameId}-hint`}
                aria-invalid={showProblem}
                autoFocus
                className="h-9 font-mono text-[12.5px]"
                id={nameId}
                maxLength={FUNCTION_LIMITS.nameLength}
                onChange={(event) => setName(event.target.value)}
                placeholder="export-unfulfilled-orders"
                value={name}
              />
              <span className="text-wz-fg-4 text-[12px]" id={`${nameId}-hint`}>
                Up to {FUNCTION_LIMITS.nameLength} characters. Flows and the
                list show it.
              </span>
              {showProblem ? (
                <span className="text-wz-red-3 text-[12px]" role="alert">
                  {problem}
                </span>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-[13px] font-medium" id={`${nameId}-rt`}>
                Runtime
              </span>
              <RadioGroup
                aria-labelledby={`${nameId}-rt`}
                className="flex gap-2"
                onValueChange={(next) => setRuntime(next as FunctionRuntime)}
                value={runtime}
              >
                {FUNCTION_RUNTIMES.map((option) => (
                  // biome-ignore lint/a11y/noLabelWithoutControl: the RadioGroupItem inside is the control; the whole card selects it.
                  <label
                    className={cn(
                      "bg-wz-panel border-wz-border text-wz-fg has-focus-visible:ring-wz-accent flex flex-1 cursor-pointer items-center gap-2.5 rounded-[10px] border p-3 has-focus-visible:ring-2",
                      runtime === option &&
                        "border-[color-mix(in_srgb,var(--wz-accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--wz-accent)_7%,transparent)]"
                    )}
                    key={option}
                  >
                    <RadioGroupItem value={option} />
                    <span className="flex flex-col">
                      <span className="font-medium">
                        {RUNTIME_LABELS[option]}
                      </span>
                      <span className="text-wz-fg-4 text-[12px]">
                        Starts from {ENTRY_FILES[option][0]}
                      </span>
                    </span>
                  </label>
                ))}
              </RadioGroup>
              <span className="text-wz-fg-4 text-[12px]">
                You can't change the runtime later.
              </span>
            </div>
          </SheetBody>
          <SheetFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="ghost"
            >
              Cancel
            </Button>
            <Button
              aria-busy={isPending}
              className="min-w-[140px]"
              type="submit"
            >
              <span className="wz-swap gap-1.5" key={String(isPending)}>
                {isPending ? (
                  <>
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                    Creating…
                  </>
                ) : (
                  "Create and open"
                )}
              </span>
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
