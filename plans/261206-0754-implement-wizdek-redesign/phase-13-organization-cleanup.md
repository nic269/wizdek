# Phase 13: Organization cleanup

## Context

- A scheduled organization deletion (`deleteDueOrganizations`, run hourly by `runOrganizationMaintenance`) deleted the files on record (`fileAsset`, `databaseBackup`) but not flow checkpoints, which have no database record and live under `organizations/{id}/flow-checkpoints/`.
- Code: `packages/storage/src/{provider,providers/*}.ts`, `packages/auth/src/organizations.ts`, `packages/api/src/jobs.ts`, `packages/flows/src/engine/assets.ts`.

## Decision (2026-12-07)

- Delete by folder instead of tracking each checkpoint in the database: storage providers gain `deletePrefix`, and the deletion job removes the organization's whole folder after the files on record. This also clears any export that was written but never recorded, and adds no database write per checkpoint.
- `@repo/auth` stays free of `@repo/storage`: the job passes `deleteOrganizationFolder(organizationId)`, and the API's job builds the prefix with `organizationObjectPrefix`, which flows also use for its keys.

## Result

- `deletePrefix` for local (removes the folder), memory and S3/R2 (lists 1,000 keys a page and deletes them in one request per page; a partial failure throws). A prefix must end in "/" and stay inside the store.
- If the folder can't be deleted, the organization is kept for the next run, as with the files on record.
- Tests: storage unit tests for all three providers and the prefix guard, auth integration (a failed folder delete keeps the organization), and API integration (a checkpoint file of the deleted organization is gone, another organization's file stays).
