# Deployment, backup and recovery

## Provision in order

1. Provision the usual Wizdek server, its public origin and a persistent writable SQLite path. Keep one owning process for the volume. `OMS_PROFILE_ENCRYPTION_KEY` must contain a base64-encoded 32-byte key. Preserve the existing key for an existing control store.
2. On first installation, while the app is stopped, run `pnpm --filter @repo/app oms:setup --owner <wizdek-user-id>` from the Wizdek checkout. The stable user ID identifies the sole OMS Management operator. Setting the same owner again is safe. An attempt to replace an existing owner fails.
3. Sign in to Wizdek as the owner, open OMS Management and choose **Add connection**. Enter the database URL and environment, then optionally the OMS API URL and service token. **Test & save** checks readable DB features and automatically verifies the API identity when configured.
4. Open **OMS Management → Settings** for the selected connection to enable writes or configure feature-specific secrets. The same Allow writes toggle controls staging and production. Verify your PostgreSQL login has the grants needed for the selected actions. Existing operation confirmation, receipts, recovery and audit still apply.

## Upgrade an existing installation

Use the Wizdek checkout with dependencies installed and the same vault key and absolute control DB path as the deployed app. For standalone container deployments, run the CLI from that checkout with the volume accessible. The Next.js standalone image does not ship the source CLI.

1. Take a consistent SQLite backup with the SQLite backup API and preserve the vault key separately. Keep the current env available for the import. Resolve accepted/running/unknown operations through the existing application and stop the app before the actual import.
2. Run `pnpm --filter @repo/app oms:setup --import-legacy --dry-run`. Dry-run uses a temporary consistent SQLite copy, prints counts and profile IDs, and discards the copy. Specify `--owner <wizdek-user-id>` if the previous policy includes several operators. Run the same command without `--dry-run` to apply. Import is transactional; a successful rerun leaves subsequent Settings edits intact.
3. Check the selected owner, current profile count, imported bindings, resource targets and initially writable profiles. The importer retains enabled writes only when both write capabilities and all legacy write conditions were previously satisfied. Other connections start with writes off. Enable any desired profile in Settings after cutover. Target resources must match a saved profile fingerprint. Resolve a mismatched binding or scope in the source configuration before retrying.
4. Remove the seven obsolete **OMS management** entries from the environment (operator allowlist, access policy, profile scopes, target bindings, global writes, backup evidence and direct resources). Keep the same SQLite path and vault key. Restart, open the existing profiles, check logs and verify optional features on the intended target. For rollback before accepting new traffic, restore the saved SQLite copy, old environment and previous Wizdek build together.

## Direct database and storage mode

Wizdek reads logs, manages settings, updates cron configuration and reads import files through the selected database. The OMS API handles immediate cron execution and business commands. The Settings panel stores the target's optional data-encryption key and S3/R2 configuration in the control store. Use the selected target's bucket and prefix. IAM credentials or the server's AWS SDK credential provider chain must allow access to that prefix. Secret reveals and downloads are audited locally. Direct settings writes use transactions, optimistic version checks and target receipts.

## Identity and trust

Management shares the public origin and session cookie with Wizdek, so they share an auth trust zone. Code/deployment separation is not compromise isolation. The native backend uses the generic Wizdek session helper directly; browser renewal remains same-origin. Never log Cookie, Set-Cookie, Authorization, connection strings, command bodies or raw file/secret responses.

OMS audit uses `actorId=null` plus immutable `externalActor.issuer/subject`; a Wizdek ID is never inserted into the OMS User foreign key.

## Backups

- Before profile/control-store maintenance, run `tsx scripts/backup-control.ts /secure/backup/control.sqlite` with `OMS_CONTROL_DB_PATH` set. The SQLite backup API includes committed WAL state. Do not copy the live database file alone.
- Back up the encryption key separately, plus deployment config/service credential references. Test decrypting a known revision in a disposable restore.
- Every prepared write stores an encrypted, checksummed before-snapshot and immutable payload before dispatch. This is a scoped recovery artifact, not a substitute for a full OMS backup before migration or broader data repair. Snapshots retain the original target fingerprint, profile revision and database identity when available.
- Use **Review restore** on a completed maintenance operation to prepare a new confirmed change on the same revision. Review the current value versus the saved value; execution uses compare-and-swap against the current version. An originally absent maintenance row is removed, restoring default behavior. Restoring other commands/provider effects is a separate domain-specific procedure.
- DB restore does not undo emails, provider actions or downstream job effects.

## Operations with uncertain results

An accepted operation keeps its profile ID, revision, actor, payload and target even when the browser changes environment. Local and target DB commits cannot be atomic together. After timeout, crash or local finalization failure:

1. Freeze further writes for that profile. The app blocks rebinding and additional writes while accepted/running/unknown operations exist.
2. Use **Check result**. Recovery uses retained credentials for the original revision.
3. Recovery acquires the same target lock as execution. A matching committed receipt completes local history. If no receipt exists, recovery durably records `not_executed` under that lock; a delayed original request then sees that cancellation and cannot execute. Local history becomes failed, permitting a newly reviewed operation.
4. If the target cannot be reached or its receipt does not match, the result stays unknown. Investigate the original operation ID, target audit/receipt and scheduler state; do not resubmit or delete the old revision/key.

The configured owner can reconcile an existing operation. The request and target receipt retain the original actor; the local audit records who reconciled it. Only the original actor may execute their prepared confirmation.

Do not rotate/revoke the only recovery credential while an operation remains uncertain.

## Single-instance lock

The control store owns a sibling `.owner` directory. Another instance fails readiness. Clean shutdown releases it; an abrupt host/process crash may leave it.

In development, new locks record the hostname and runtime. A new dev process automatically recovers a lock only when it belongs to development on the same host and its PID is confirmed absent (`ESRCH`). Recovery is serialized; live PIDs, permission errors, malformed/legacy metadata and other hosts fail closed. Use a local, unshared control-store path for development. Production never automatically reclaims a lock. If recovery itself is interrupted, its `.owner.recovery` directory also requires the manual procedure below.

To recover a stale lock: stop all instances, confirm no process/container can still write the volume, snapshot the database/WAL and lock metadata, then remove only the stale owner directory and start one instance. Never steal a live/ambiguous lock.

## Removal

Freeze writes → consistent snapshot + separate key backup → drain/reconcile every accepted/running/unknown operation → terminal ledger evidence → revoke bridge credentials and diagnostic grants → stop the management owner → remove `apps/app/app/works/oms-management`, the `/oms` alias, dedicated workflow and navigation wiring. Keep the generic identity endpoint; other Wizdek apps use it independently.

If any operation remains unknown, retain read-only recovery, the old encrypted revisions and key. Removing this app does not restore retired legacy tools automatically.

The removal rehearsal script copies source into a temporary directory, removes only management wiring there, supplies non-secret Wizdek build values and no OMS environment variables, then checks surviving auth/API and builds the main Wizdek app. It never edits the working checkout.
