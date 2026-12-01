"use client";

import { apiClient } from "@repo/api/client";
import { type Environment, notifyAction } from "@repo/design-system";
import { useRef, useState } from "react";
import type { Store } from "./store-labels";

interface Fields {
  accessToken: string;
  apiVersion: string;
  environment: Environment;
  name: string;
  shopDomain: string;
  webhookSecret: string;
}

const SHOP_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const API_VERSION = /^(\d{4}-\d{2}|unstable)$/;

function validateChanges(
  changes: Partial<Omit<Fields, "name">> & { name?: string | null }
) {
  if (changes.name === "") {
    return "Enter a store name.";
  }
  if (
    changes.shopDomain !== undefined &&
    !SHOP_DOMAIN.test(changes.shopDomain)
  ) {
    return "Enter a domain like your-store.myshopify.com.";
  }
  if (
    changes.apiVersion !== undefined &&
    !API_VERSION.test(changes.apiVersion)
  ) {
    return "Enter an API version like 2026-07.";
  }
  if (changes.accessToken !== undefined && changes.accessToken.length < 8) {
    return "Enter at least 8 characters for the access token.";
  }
  if (changes.webhookSecret !== undefined && changes.webhookSecret.length < 8) {
    return "Enter at least 8 characters for the webhook secret.";
  }
  return null;
}

/** Mount a fresh draft for each edit session. Untouched values follow store refreshes. */
export function useStoreEditDraft(
  store: Store,
  onSaved: () => void,
  onClose: () => void
) {
  const [edits, setEdits] = useState<Partial<Fields>>({});
  const [resetName, setResetName] = useState(false);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const original: Fields = {
    accessToken: "",
    apiVersion: store.apiVersion,
    environment: store.environment,
    name: store.name,
    shopDomain: store.shopDomain,
    webhookSecret: "",
  };
  const values = { ...original, ...edits };
  const name = resetName && store.nameCustomized ? null : values.name.trim();
  const shopDomain = values.shopDomain.trim().toLowerCase();
  const apiVersion = values.apiVersion.trim();
  const staticToken = store.strategy === "STATIC_TOKEN";
  const canVerifyVersion =
    store.status === "CONNECTED" ||
    (staticToken && values.accessToken.trim().length >= 8);
  const changes = {
    ...((name === null ||
      (edits.name !== undefined && name !== store.name.trim())) && { name }),
    ...(staticToken &&
      edits.shopDomain !== undefined &&
      shopDomain !== store.shopDomain && { shopDomain }),
    ...(values.environment !== store.environment && {
      environment: values.environment,
    }),
    ...(edits.apiVersion !== undefined &&
      apiVersion !== store.apiVersion && { apiVersion }),
    ...(staticToken &&
      values.accessToken !== "" && { accessToken: values.accessToken.trim() }),
    ...(staticToken &&
      values.webhookSecret !== "" && {
        webhookSecret: values.webhookSecret.trim(),
      }),
  };
  const dirty = Object.keys(changes).length > 0;
  const validationError =
    changes.apiVersion && !canVerifyVersion
      ? "Reconnect the store to update its API version."
      : validateChanges(changes);
  const canSave = dirty && !validationError && !saving;

  function change<K extends keyof Fields>(field: K, value: Fields[K]) {
    if (field === "name") {
      setResetName(false);
    }
    setEdits((current) => {
      const next = { ...current, [field]: value };
      if (value === original[field]) {
        delete next[field];
      }
      return next;
    });
  }

  async function save() {
    if (!canSave || pending.current) {
      return;
    }
    pending.current = true;
    setSaving(true);
    try {
      await notifyAction(
        apiClient.shopifyStores.saveSettings({ storeId: store.id, ...changes }),
        {
          error: "Could not save store settings",
          loading: "Saving store settings…",
          success: "Store settings saved",
        }
      );
      onClose();
      await onSaved();
    } catch {
      // The request toast reports failures. Keep all edits available for retry.
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return {
    canEditVersion: canVerifyVersion || values.apiVersion !== store.apiVersion,
    canSave,
    change,
    dirty,
    resetName,
    save,
    saving,
    setResetName,
    validationError,
    values,
  };
}

export type StoreEditDraft = ReturnType<typeof useStoreEditDraft>;
