"use client";

import {
  Button,
  Input,
  LoaderCircle,
  Lock,
  Trash2,
  toast,
} from "@repo/design-system";
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@repo/design-system/components/ui/sheet";
import { Textarea } from "@repo/design-system/components/ui/textarea";
import { useId, useState } from "react";
import { DeleteChoice, type DeleteMode } from "./definitions-table";
import { typeLabel } from "./metafield-types";
import { type Definition, definitionKey } from "./metafields-api";

export interface DefinitionChanges {
  description: string;
  name: string;
}

const READ_ONLY =
  "bg-wz-subtle border-wz-line-2 text-wz-fg-3 flex h-9 items-center gap-2 rounded-[8px] border px-2.5 text-[13px]";

interface EditProps {
  canMutate: boolean;
  onClose: () => void;
  /** Resolves true once the definition is gone. */
  onDelete: (definition: Definition, mode: DeleteMode) => Promise<boolean>;
  onSave: (definition: Definition, changes: DefinitionChanges) => Promise<void>;
  resource: { label: string; one: string };
  storeName: string;
}

/**
 * Renames a definition or changes its description, in a right drawer. It can
 * also delete the definition, after asking what happens to its values.
 */
export function EditDrawer({
  definition,
  ...props
}: EditProps & { definition: Definition | null }) {
  // Keep the contents mounted until the slide out finishes.
  const [last, setLast] = useState(definition);
  if (definition && definition !== last) {
    setLast(definition);
  }
  const shown = definition ?? last;
  return (
    <Sheet
      onOpenChange={(next) => (next ? null : props.onClose())}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setLast(null);
        }
      }}
      open={definition !== null}
    >
      <SheetContent
        className="gap-0 p-0 data-[side=right]:w-[min(480px,calc(100%-16px))]"
        side="right"
      >
        {shown ? (
          <EditForm {...props} definition={shown} key={shown.id} />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function EditForm({
  canMutate,
  definition,
  onClose,
  onDelete,
  onSave,
  resource,
  storeName,
}: EditProps & { definition: Definition }) {
  const [asking, setAsking] = useState(false);
  const [name, setName] = useState(definition.name);
  const [description, setDescription] = useState(definition.description ?? "");
  const [busy, setBusy] = useState(false);
  const nameId = useId();
  const descriptionId = useId();
  const changed =
    name.trim() !== definition.name ||
    description !== (definition.description ?? "");
  const save = async () => {
    setBusy(true);
    try {
      await onSave(definition, { description, name: name.trim() });
    } catch (cause) {
      toast.error(`Couldn't save ${definition.name}`, {
        description:
          cause instanceof Error
            ? cause.message
            : "Your changes are kept. Try again.",
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <SheetHeader>
        <SheetTitle className="truncate">Edit {definition.name}</SheetTitle>
        <SheetDescription>
          {resource.label} definition on {storeName}
        </SheetDescription>
      </SheetHeader>
      <SheetBody>
        <div className="flex flex-col gap-1.5">
          <label className="text-[13px] font-medium" htmlFor={nameId}>
            Name
          </label>
          <Input
            disabled={!canMutate || busy || asking}
            id={nameId}
            maxLength={255}
            onChange={(event) => setName(event.target.value)}
            value={name}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-[13px] font-medium" htmlFor={descriptionId}>
            Description
          </label>
          <Textarea
            className="field-sizing-fixed resize-y"
            disabled={!canMutate || busy || asking}
            id={descriptionId}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            value={description}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-medium">Namespace and key</span>
            <span className={`${READ_ONLY} font-mono text-[12.5px]`}>
              <Lock aria-hidden="true" className="size-3.5 flex-none" />
              <span className="truncate">{definitionKey(definition)}</span>
            </span>
          </div>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[13px] font-medium">Type</span>
            <span className={READ_ONLY}>
              <Lock aria-hidden="true" className="size-3.5 flex-none" />
              <span className="truncate">
                {typeLabel(definition.type.name)}
              </span>
            </span>
          </div>
        </div>
        <p className="text-wz-fg-4 m-0 text-[12.5px]">
          Shopify doesn't allow changing the key or type of an existing
          definition. Create a new one instead.
        </p>
      </SheetBody>
      {asking ? (
        <SheetFooter className="wz-up flex-wrap justify-start" role="alert">
          <DeleteChoice
            buttonClassName="h-8"
            count={definition.metafieldsCount}
            definitionKey={definitionKey(definition)}
            onCancel={() => setAsking(false)}
            onDelete={async (mode) => {
              if (await onDelete(definition, mode)) {
                onClose();
              }
            }}
            resource={resource}
          />
        </SheetFooter>
      ) : (
        <SheetFooter>
          <Button
            className="text-wz-red-3 mr-auto"
            disabled={busy || !canMutate}
            onClick={() => setAsking(true)}
            title={
              canMutate ? undefined : "Needs the graphql:mutate permission"
            }
            type="button"
            variant="ghost"
          >
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
          <Button
            disabled={busy}
            onClick={onClose}
            type="button"
            variant="ghost"
          >
            Cancel
          </Button>
          <Button
            aria-busy={busy}
            className="min-w-[120px]"
            disabled={busy || !canMutate || !changed || !name.trim()}
            type="submit"
          >
            {busy ? (
              <span className="wz-swap gap-1.5">
                <LoaderCircle aria-hidden="true" className="animate-spin" />
                Saving…
              </span>
            ) : (
              <span className="wz-swap">Save changes</span>
            )}
          </Button>
        </SheetFooter>
      )}
    </form>
  );
}
