"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import { Button, toast } from "@repo/design-system";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@repo/design-system/components/ui/alert-dialog";
import { useState } from "react";
import type { Store } from "./store-labels";

export type StoreAction = "delete" | "disconnect";

export function StoreActionDialog({
  action,
  store,
  onClose,
  onSaved,
}: {
  action: StoreAction;
  store: Store;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [pending, setPending] = useState(false);
  const isDelete = action === "delete";
  const label = isDelete ? "Delete" : "Disconnect";

  const confirm = () => {
    setPending(true);
    toast.promise(
      async () => {
        const input = { storeId: store.id };
        if (isDelete) {
          await apiClient.shopifyStores.remove(input);
        } else {
          await apiClient.shopifyStores.disconnect(input);
        }
        await onSaved();
      },
      {
        error: (cause) => ({
          description: getApiErrorMessage(cause, "Try again."),
          message: `Could not ${action} store`,
        }),
        finally: () => setPending(false),
        loading: isDelete ? "Deleting store…" : "Disconnecting store…",
        success: isDelete ? "Store deleted" : "Store disconnected",
      }
    );
  };

  return (
    <AlertDialog
      onOpenChange={(open) => {
        if (!(open || pending)) {
          onClose();
        }
      }}
      open
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {label} {store.name}?
          </AlertDialogTitle>
          <AlertDialogDescription>
            <strong className="break-all">{store.shopDomain}</strong>.{" "}
            {isDelete
              ? "Permanently delete this store from the toolkit, including its credentials, function grants, flow activations and flow run history. Flow definitions are kept."
              : "Remove its access tokens, revoke its function grants and turn off its flow activations. The store and its run history stay in the toolkit."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <Button disabled={pending} onClick={confirm} variant="danger">
            {label} store
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
