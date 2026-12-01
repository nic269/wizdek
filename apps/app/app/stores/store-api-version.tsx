"use client";

import { Input } from "@repo/design-system";
import type { StoreEditDraft } from "./store-edit-draft";

export const ApiVersionSetting = ({ draft }: { draft: StoreEditDraft }) => (
  <Input
    aria-label="API version"
    autoComplete="off"
    className="min-w-[10ch]"
    disabled={draft.saving || !draft.canEditVersion}
    maxLength={16}
    onChange={(event) => draft.change("apiVersion", event.target.value)}
    placeholder="YYYY-MM"
    required
    spellCheck={false}
    value={draft.values.apiVersion}
  />
);
