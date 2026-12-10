"use client";

import { apiClient, getApiErrorMessage } from "@repo/api/client";
import {
  Check,
  Copy,
  DockButton,
  DockConfirm,
  DockSeparator,
  Download,
  SelectionDock,
  Trash2,
  toast,
} from "@repo/design-system";
import { useEffect, useRef, useState } from "react";
import { plural } from "../lib/format";
import {
  backupDownloadPath,
  type DatabaseBackup,
  isBackupActive,
  restoreCommand,
} from "./database-labels";

/** How long the copy icon stays a tick. */
const COPIED_MS = 1600;
/** Browsers drop downloads started in the same instant; space them out. */
const DOWNLOAD_GAP_MS = 400;

const downloadAll = (backups: readonly DatabaseBackup[]) => {
  for (const [index, backup] of backups.entries()) {
    window.setTimeout(() => {
      const link = document.createElement("a");
      link.href = backupDownloadPath(backup.id);
      link.download = backup.fileName ?? "";
      document.body.append(link);
      link.click();
      link.remove();
    }, index * DOWNLOAD_GAP_MS);
  }
};

/** Download, copy a restore command for, or delete the checked backups. */
export function BackupsDock({
  backups,
  onClear,
  onDeleted,
}: {
  backups: readonly DatabaseBackup[];
  onClear: () => void;
  onDeleted: (ids: readonly string[]) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (copiedTimer.current) {
        window.clearTimeout(copiedTimer.current);
      }
    },
    []
  );

  const completed = backups.filter(
    (backup) => backup.status === "COMPLETED" && backup.fileName
  );
  const deletable = backups.filter((backup) => !isBackupActive(backup.status));
  const downloadLabel =
    completed.length === backups.length
      ? "Download"
      : `Download ${completed.length} completed`;

  const copyRestore = async () => {
    try {
      await navigator.clipboard.writeText(
        restoreCommand(completed.map((backup) => backup.fileName ?? ""))
      );
      setCopied(true);
      copiedTimer.current = window.setTimeout(
        () => setCopied(false),
        COPIED_MS
      );
    } catch {
      toast.error("Couldn't copy the restore command");
    }
  };

  const remove = async () => {
    setBusy(true);
    const results = await Promise.allSettled(
      deletable.map((backup) =>
        apiClient.databaseBackups.delete({ backupId: backup.id })
      )
    );
    const deleted = deletable
      .filter((_, index) => results[index]?.status === "fulfilled")
      .map(({ id }) => id);
    const failed = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected"
    );
    if (deleted.length > 0) {
      toast.success(
        deleted.length === 1
          ? "Backup deleted"
          : `${plural(deleted.length, "backup")} deleted`
      );
    }
    if (failed) {
      toast.error(
        `Couldn't delete ${plural(deletable.length - deleted.length, "backup")}`,
        { description: getApiErrorMessage(failed.reason, "Try again.") }
      );
    }
    setBusy(false);
    setConfirming(false);
    onDeleted(deleted);
  };

  return (
    <>
      {confirming ? (
        <DockConfirm
          busy={busy}
          confirmLabel={`Delete ${plural(deletable.length, "backup")}`}
          description="Their files are removed from storage. This can't be undone."
          onCancel={() => setConfirming(false)}
          onConfirm={remove}
          title={`Delete ${plural(deletable.length, "backup")}?`}
        />
      ) : null}
      <SelectionDock count={backups.length} onClear={onClear}>
        <DockButton
          disabled={completed.length === 0}
          label={downloadLabel}
          onClick={() => downloadAll(completed)}
          shortLabel="Download"
        >
          <Download />
        </DockButton>
        <DockButton
          disabled={completed.length === 0}
          label={copied ? "Copied" : "Copy restore command"}
          onClick={copyRestore}
          shortLabel="Copy"
        >
          {copied ? <Check /> : <Copy />}
        </DockButton>
        <DockSeparator />
        <DockButton
          danger
          disabled={busy || deletable.length === 0}
          label="Delete"
          onClick={() => setConfirming(true)}
        >
          <Trash2 />
        </DockButton>
      </SelectionDock>
    </>
  );
}
