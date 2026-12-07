# Phase 11: Organization

## Context

- Board: Organization (one board, three pages: Settings, Members, Access; Access has Roles and Audit views).
- Code: `apps/app/app/settings/*` (general settings, members panel, access panel with roles, assignments and audit log), `packages/api/src/{contracts,routers}/organizations.ts`, `packages/auth/{access-control,invitations,organizations}.ts`, `packages/access-control`, `packages/database/prisma/schema.prisma`, `packages/api/src/jobs.ts`.

## Requirements

1. Header "Organization / [org] / [page]"; title and description per page; Settings, Members and Access as a button tab group (Members shows its count). The routes stay `/settings`, `/settings/members`, `/settings/access`.
2. Settings
   - Your profile: name (required), email with Verified, "Signed in with email and password · Reset password", Save profile with Saving… / Saved.
   - Organization: name (required), organization ID, "Created … · N members · N stores", Save with Saving… / Saved. Only people with `organization:update` can edit.
   - Delete organization (Owner only): "Delete organization…", type the slug to confirm, deletion scheduled 7 days later, a notice with the date and "Cancel deletion".
3. Members
   - Invite a member: email, role, Send invite with Sending… / Invited.
   - Members: count, "Find a member", columns Member (name, email, You), Role (Owner pill or a role select), Joined, Last active; a row menu with "Remove from [org]" and an inline confirm.
   - Invitations: count, columns Email, Role, Invited by, Status; Copy link for live invitations, Resend for expired ones, and an inline "Revoke?".
4. Access
   - Roles view: Role (name, description), Type (System / Custom), Members, Permissions, Edit for custom roles; "Create role"; the note that system roles can't be changed.
   - Role drawer: name, description, "Start from" a system role, permission groups with toggles and a count, the in-use note, Delete role when editing, Save.
   - Audit view: category filter, "Member or target" filter, Export CSV, rows (When, Member, Action, Target) that expand to their details, "Events are kept for 400 days."

## Decisions (2026-12-07)

- The board's "Who can reach what" view (per-member scope over stores and connections) is left out. (User decision.)
- Deleting an organization is scheduled 7 days later and can be cancelled until then; a background job deletes it when due. (User decision.)
- Invitation tokens are stored hashed, so "Copy link" makes a new link (the old one stops working) and copies it; expired invitations get "Resend", which emails a new link. (User decision.)
- Board sample data (Wizloft, org_7f3k2m9q, Evisu, "Developer") never ships; roles are the organization's real roles.

## Backend work

- Schema: `Organization.deletionScheduledFor`.
- API: organizations `update` (name), `scheduleDeletion`, `cancelDeletion`; organization list answers `createdAt` and `deletionScheduledFor`; members `remove` and `lastActiveAt` (latest session); invitations `renew` (new link, optionally emailed); roles `update` and `delete` (custom roles only), role list answers member counts; audit log filter by member or target and a CSV export.
- Job: an hourly organization maintenance schedule that deletes organizations past their deletion date (with their stored files) and audit events older than 400 days.
- Every new action writes an audit event and has unit and integration tests.

## Validation

- `pnpm check:ci`, `pnpm check-types`, unit and integration tests, the e2e suite (settings, members and access specs updated).
- Check each page and drawer in the running app in dark and light.

## Result (2026-12-07)

- All three pages, the role drawer and the audit view are built as above and checked in the running app in dark and light.
- The audit "Member or target" filter matches the member's name or email, the target id, and the names the log shows as the target (email, role, flow, store, connection), ignoring case.
- Delete in the role drawer shows the trash icon and "Delete"; a role that still has members can't be deleted.
- Tests: auth and API integration tests for every new action; e2e `organization-settings.spec.ts` (rename, schedule and cancel deletion, role create/edit/delete with the audit search), `invitations.spec.ts` and `database.spec.ts` now take the invite link from Copy link.
- Not covered: flow checkpoint files under `organizations/{id}/flow-checkpoints/` aren't tracked in the database, so the deletion job can't remove them; storage has no list or prefix delete yet. Moved to phase 13.
