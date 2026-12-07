"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Button,
  ErrorAlert,
  Input,
  notifyAction,
  Trash2,
} from "@repo/design-system";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/design-system/components/ui/alert-dialog";
import {
  SheetBody,
  SheetFooter,
} from "@repo/design-system/components/ui/sheet";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import { FUNCTION_LIMITS, RUNTIME_LABELS } from "@repo/functions/definition";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useId, useState } from "react";
import { Checkbox, Field } from "../../lib/form-parts";
import { OptionSelect } from "../../lib/option-select";
import { ConnectionsSection } from "./connections-section";
import type { CodeFunction, FunctionEditor } from "./use-function-editor";

const MEMORY_OPTIONS = FUNCTION_LIMITS.memoryMb.map((mb) => ({
  label: `${mb} MB`,
  value: String(mb),
}));

const DeleteFunction = ({ fn }: { fn: CodeFunction }) => {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const remove = async () => {
    setIsWorking(true);
    try {
      await notifyAction(apiClient.functions.delete({ functionId: fn.id }), {
        error: "Could not delete the function",
        loading: "Deleting function…",
        success: "Function deleted",
      });
      router.push("/functions");
    } catch {
      // The action toast reports the error.
      setIsWorking(false);
    }
  };
  return (
    <section className="border-wz-active flex items-center gap-3 border-t pt-[18px]">
      <span className="flex flex-1 flex-col gap-0.5">
        <h3 className="m-0 text-[13px] font-medium">Delete function</h3>
        <span className="text-wz-fg-4 text-[12px]">
          Removes its files and run history.
        </span>
      </span>
      <Button
        className="h-8"
        onClick={() => setOpen(true)}
        type="button"
        variant="destructive"
      >
        <Trash2 aria-hidden="true" />
        Delete
      </Button>
      <AlertDialog onOpenChange={setOpen} open={open}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {fn.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its files and every run are removed. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button disabled={isWorking} onClick={remove} variant="danger">
              {isWorking ? "Deleting…" : "Delete function"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};

function FlowActionsSection({
  canManage,
  editor,
  fn,
}: {
  canManage: boolean;
  editor: FunctionEditor;
  fn: CodeFunction;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const toggle = async (key: string, checked: boolean) => {
    setIsSaving(true);
    try {
      await notifyAction(
        editor.setFlowActions(
          checked
            ? [...fn.flowActionKeys, key]
            : fn.flowActionKeys.filter((enabled) => enabled !== key)
        ),
        {
          error: "Could not update the flow actions",
          loading: "Updating flow actions…",
          success: "Flow actions updated",
        }
      );
    } catch {
      // The action toast reports the error.
    } finally {
      setIsSaving(false);
    }
  };

  if (!fn.actions.length) {
    return null;
  }
  return (
    <section className="border-wz-active flex flex-col gap-2 border-t pt-[18px]">
      <h3 className="m-0 text-[13px] font-medium">Use in Flows</h3>
      {fn.actions.map((action) => (
        <Checkbox
          checked={fn.flowActionKeys.includes(action.key)}
          disabled={
            !canManage ||
            isSaving ||
            editor.isDirty ||
            editor.isSaving ||
            (fn.paramsStale && !fn.flowActionKeys.includes(action.key))
          }
          key={action.key}
          label={action.label}
          onChange={(checked) => toggle(action.key, checked)}
        />
      ))}
    </section>
  );
}

/** Name, description and limits, then flow actions, connections and delete. */
export function SettingsTab({
  canManage,
  canRun,
  editor,
  fn,
  onClose,
}: {
  canManage: boolean;
  canRun: boolean;
  editor: FunctionEditor;
  fn: CodeFunction;
  onClose: () => void;
}) {
  const formId = useId();
  const [name, setName] = useState(fn.name);
  const [description, setDescription] = useState(fn.description ?? "");
  const [timeout, setTimeoutSeconds] = useState(String(fn.timeoutSeconds));
  const [memory, setMemory] = useState(String(fn.memoryMb));
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setName(fn.name);
    setDescription(fn.description ?? "");
    setTimeoutSeconds(String(fn.timeoutSeconds));
    setMemory(String(fn.memoryMb));
  }, [fn.description, fn.memoryMb, fn.name, fn.timeoutSeconds]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsSaving(true);
    try {
      await notifyAction(
        editor.updateSettings({
          description: description.trim() || null,
          memoryMb: Number(memory),
          name: name.trim(),
          timeoutSeconds: Number(timeout),
        }),
        {
          error: "Could not save the settings",
          loading: "Saving settings…",
          success: "Settings saved",
        }
      );
    } catch (cause) {
      setError(getApiErrorMessage(cause, "Could not save the settings."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      {/* Positioned, so hidden form inputs scroll with the drawer. */}
      <SheetBody className="relative p-5">
        <form
          className="flex flex-col gap-[18px]"
          id={formId}
          onSubmit={submit}
        >
          <Field label="Name">
            <Input
              aria-label="Name"
              className="h-9"
              disabled={!canManage}
              maxLength={FUNCTION_LIMITS.nameLength}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </Field>
          <Field label="Description">
            <Textarea
              aria-label="Description"
              disabled={!canManage}
              maxLength={FUNCTION_LIMITS.descriptionLength}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              value={description}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field
              hint={`Up to ${FUNCTION_LIMITS.timeoutSeconds} seconds.`}
              label="Timeout in seconds"
            >
              <Input
                aria-label="Timeout in seconds"
                className="h-9 font-mono"
                disabled={!canManage}
                max={FUNCTION_LIMITS.timeoutSeconds}
                min={1}
                onChange={(event) => setTimeoutSeconds(event.target.value)}
                required
                step={1}
                type="number"
                value={timeout}
              />
            </Field>
            <Field label="Memory">
              <OptionSelect
                aria-label="Memory"
                className="h-9"
                disabled={!canManage}
                onValueChange={(value) => setMemory(value)}
                options={MEMORY_OPTIONS}
                value={memory}
              />
            </Field>
          </div>
          <p className="text-wz-fg-4 m-0 text-[12.5px]">
            Runtime: {RUNTIME_LABELS[fn.runtime]}. It can't be changed.
          </p>
          {error ? <ErrorAlert message={error} title="Not saved." /> : null}
        </form>
        <FlowActionsSection
          canManage={canManage && canRun}
          editor={editor}
          fn={fn}
        />
        <ConnectionsSection
          canManage={canManage}
          functionId={fn.id}
          organizationId={fn.organizationId}
        />
        {canManage ? <DeleteFunction fn={fn} /> : null}
      </SheetBody>
      {canManage ? (
        <SheetFooter className="bg-wz-subtle border-wz-active p-4">
          <Button className="h-9 px-3.5" onClick={onClose} variant="secondary">
            Cancel
          </Button>
          <Button
            aria-busy={isSaving}
            className="h-9 min-w-[128px] px-3.5"
            disabled={isSaving || !name.trim()}
            form={formId}
            type="submit"
          >
            {isSaving ? "Saving settings…" : "Save settings"}
          </Button>
        </SheetFooter>
      ) : null}
    </>
  );
}
