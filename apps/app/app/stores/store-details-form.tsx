"use client";

import { apiClient } from "@repo/api/client";
import {
  Button,
  CopyAction,
  Input,
  RotateCcw,
  SecretInput,
  SegmentedControl,
} from "@repo/design-system";
import { Field, FieldLabel } from "@repo/design-system/components/ui/field";
import type { StoreEditDraft } from "./store-edit-draft";
import { ENVIRONMENT_OPTIONS, type Store } from "./store-labels";

type StoreSecret = "accessToken" | "webhookSecret";

const SECRET_LABELS: Record<StoreSecret, string> = {
  accessToken: "Access token",
  webhookSecret: "Webhook secret",
};

const fetchSecret = async (store: Store, secret: StoreSecret) =>
  (await apiClient.shopifyStores.revealSecret({ secret, storeId: store.id }))
    .data.value;

/**
 * Writes the secret to the clipboard without ever rendering it. The clipboard
 * item is created during the click, so browsers that need a user gesture
 * (Safari) still accept a value that arrives later.
 */
const writeSecretToClipboard = async (store: Store, secret: StoreSecret) => {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard.write) {
    const blob = fetchSecret(store, secret).then(
      (value) => new Blob([value], { type: "text/plain" })
    );
    await navigator.clipboard.write([
      new ClipboardItem({ "text/plain": blob }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await fetchSecret(store, secret));
};

/** Copies a store's access token or webhook secret; each copy is audited. */
const CopySecretButton = ({
  disabled = false,
  secret,
  store,
}: {
  secret: StoreSecret;
  store: Store;
  disabled?: boolean;
}) => (
  <CopyAction
    disabled={disabled}
    iconOnly
    label={`Copy ${SECRET_LABELS[secret].toLowerCase()}`}
    onCopy={() => writeSecretToClipboard(store, secret)}
  />
);

interface EditFieldProps {
  draft: StoreEditDraft;
  store: Store;
}

const DISABLED_ENVIRONMENT_OPTIONS = ENVIRONMENT_OPTIONS.map((option) => ({
  ...option,
  disabled: true,
}));

const SecretField = ({
  draft,
  store,
  secret,
  hasSavedValue,
  placeholder,
}: EditFieldProps & {
  secret: StoreSecret;
  hasSavedValue: boolean;
  placeholder: string;
}) => (
  <Field className="gap-1.5">
    <FieldLabel htmlFor={secret}>{SECRET_LABELS[secret]}</FieldLabel>
    <div className="flex items-center gap-2 [&_[data-slot=button]]:h-8">
      <div className="min-w-0 flex-1">
        <SecretInput
          className="text-sm"
          disabled={draft.saving}
          helper={null}
          id={secret}
          maxLength={512}
          minLength={8}
          onChange={(event) => draft.change(secret, event.target.value)}
          placeholder={hasSavedValue ? "••••••••" : placeholder}
          value={draft.values[secret]}
        />
      </div>
      <CopySecretButton
        disabled={!hasSavedValue || draft.saving || draft.values[secret] !== ""}
        secret={secret}
        store={store}
      />
    </div>
  </Field>
);

export const WebhookSecretField = ({
  canManage,
  draft,
  store,
}: EditFieldProps & { canManage: boolean }) =>
  canManage ? (
    <SecretField
      draft={draft}
      hasSavedValue={store.hasWebhookSecret}
      placeholder="Paste webhook signing secret"
      secret="webhookSecret"
      store={store}
    />
  ) : (
    <div className="flex flex-col gap-1.5">
      <h3 className="font-semibold text-base">Webhook secret</h3>
      <span className="text-sm">
        {store.hasWebhookSecret ? "Secret set" : "Missing"}
      </span>
    </div>
  );

export const StoreDetailsForm = ({ draft, store }: EditFieldProps) => (
  <div className="flex flex-col gap-3.5">
    <Field className="gap-1.5">
      <FieldLabel htmlFor="store-name">Store name</FieldLabel>
      <Input
        autoComplete="off"
        disabled={draft.saving}
        id="store-name"
        maxLength={120}
        onChange={(event) => draft.change("name", event.target.value)}
        placeholder={draft.resetName ? "Use the Shopify name" : undefined}
        value={draft.resetName ? "" : draft.values.name}
      />
      {store.nameCustomized ? (
        <Button
          className="h-auto w-fit! p-0 text-xs"
          disabled={draft.saving}
          onClick={() => draft.setResetName(!draft.resetName)}
          type="button"
          variant="link"
        >
          <RotateCcw className="size-3" />
          {draft.resetName ? "Undo name reset" : "Use the Shopify name"}
        </Button>
      ) : null}
    </Field>
    <Field className="gap-1.5">
      <FieldLabel htmlFor="store-domain">Store domain</FieldLabel>
      <Input
        autoComplete="off"
        className="text-sm tabular-nums"
        disabled={draft.saving}
        id="store-domain"
        onChange={(event) => draft.change("shopDomain", event.target.value)}
        placeholder="your-store.myshopify.com"
        readOnly={store.strategy !== "STATIC_TOKEN"}
        spellCheck={false}
        value={draft.values.shopDomain}
      />
    </Field>
    <Field className="items-start gap-1.5">
      <span className="font-medium text-sm">Environment</span>
      <SegmentedControl
        aria-label="Environment"
        className="w-fit max-w-full flex-wrap"
        onValueChange={(value) => draft.change("environment", value)}
        options={
          draft.saving ? DISABLED_ENVIRONMENT_OPTIONS : ENVIRONMENT_OPTIONS
        }
        value={draft.values.environment}
      />
    </Field>
    {store.strategy === "STATIC_TOKEN" ? (
      <SecretField
        draft={draft}
        hasSavedValue={store.status !== "DISCONNECTED"}
        placeholder="Paste Admin API access token"
        secret="accessToken"
        store={store}
      />
    ) : (
      <Field className="gap-1.5">
        <FieldLabel htmlFor="managed-access-token">Access token</FieldLabel>
        <div className="flex items-center gap-2 [&_[data-slot=button]]:size-8">
          <Input
            className="min-w-0 flex-1"
            id="managed-access-token"
            readOnly
            value={store.status === "DISCONNECTED" ? "" : "••••••••"}
          />
          <CopySecretButton
            disabled={draft.saving || store.status === "DISCONNECTED"}
            secret="accessToken"
            store={store}
          />
        </div>
      </Field>
    )}
  </div>
);
