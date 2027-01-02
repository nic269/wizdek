import { type KnownPermission, PERMISSION_CATALOG } from "@repo/access-control";
import { z } from "zod";
import {
  apiContract,
  cursorPaginationInputSchema,
  dataEnvelope,
  emptyInputSchema,
  paginatedDataEnvelope,
} from "./base";

const permissionPairSchemas = PERMISSION_CATALOG.map(({ action, module }) =>
  z.object({ action: z.literal(action), module: z.literal(module) })
);

export const permissionSchema = z.union(
  permissionPairSchemas as [
    (typeof permissionPairSchemas)[number],
    (typeof permissionPairSchemas)[number],
    ...(typeof permissionPairSchemas)[number][],
  ]
) as z.ZodType<KnownPermission>;

export const invitationStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "REVOKED",
  "EXPIRED",
  "DECLINED",
]);

export const membershipStatusSchema = z.enum(["ACTIVE", "INVITED", "DISABLED"]);

export const organizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: z.string().nullable(),
  slug: z.string(),
});

export const invitationSchema = z.object({
  roleNameSnapshot: z.string().nullable().optional(),
  createdAt: z.date(),
  email: z.email(),
  expiresAt: z.date(),
  id: z.string(),
  invitedBy: z.object({ name: z.string() }).nullable(),
  role: z.object({ id: z.string(), name: z.string() }).nullable(),
  status: invitationStatusSchema,
});

export const createdInvitationSchema = z.object({
  acceptUrl: z.url(),
  delivery: z.enum(["sent", "failed"]),
  email: z.email(),
  expiresAt: z.date(),
  id: z.string(),
  status: z.literal("PENDING"),
});

/** A new link for an invitation; `delivery` says whether it was emailed. */
export const renewedInvitationSchema = z.object({
  acceptUrl: z.url(),
  delivery: z.enum(["sent", "failed", "not_sent"]),
  email: z.email(),
  expiresAt: z.date(),
  id: z.string(),
});

export const roleSchema = z.object({
  updatedAt: z.date(),
  /** Active members holding the role. */
  _count: z.object({ memberships: z.number().int().nonnegative() }),
  description: z.string().nullable(),
  id: z.string(),
  /** System roles (Owner, Admin, Member, Viewer) can't be changed. */
  isSystem: z.boolean(),
  name: z.string(),
  permissions: z.array(permissionSchema),
});

export const memberSchema = z.object({
  createdAt: z.date(),
  id: z.string(),
  /** When they last used the app, from their latest session. */
  lastActiveAt: z.date().nullable(),
  role: z.object({ id: z.string(), name: z.string() }).nullable(),
  status: z.literal("ACTIVE"),
  user: z.object({ email: z.email(), id: z.string(), name: z.string() }),
});

export const auditLogSchema = z.object({
  action: z.string(),
  actor: z.object({ email: z.email(), name: z.string() }).nullable(),
  createdAt: z.date(),
  id: z.string(),
  metadata: z.unknown(),
  targetId: z.string().nullable(),
  targetType: z.string().nullable(),
});

const AUDIT_ACTION_PREFIX_PATTERN =
  /^[a-z0-9_.]{1,64}(,[a-z0-9_.]{1,64}){0,5}$/;

const organizationIdInput = z.object({ organizationId: z.string().min(1) });
const invitationIdInput = organizationIdInput.extend({
  invitationId: z.string().min(1),
});
const membershipIdInput = organizationIdInput.extend({
  membershipId: z.string().min(1),
});
const roleIdInput = organizationIdInput.extend({
  expectedUpdatedAt: z.iso.datetime().optional(),
  roleId: z.string().min(1),
});
const roleFieldsInput = {
  description: z.string().trim().max(160).optional(),
  name: z.string().trim().min(2).max(40),
  permissions: z.array(permissionSchema).min(1),
};
const organizationPageInput = organizationIdInput.extend(
  cursorPaginationInputSchema.shape
);

/** A function run started on its own (not by a flow), for the dashboard. */
export const overviewFunctionRunSchema = z.object({
  createdAt: z.date(),
  durationMs: z.number().int().nullable(),
  exitCode: z.number().int().nullable(),
  functionId: z.string(),
  functionName: z.string(),
  id: z.string(),
  number: z.number().int(),
  startedAt: z.date().nullable(),
  status: z.enum([
    "QUEUED",
    "RUNNING",
    "SUCCEEDED",
    "FAILED",
    "TIMED_OUT",
    "CANCELED",
  ]),
});

/**
 * The dashboard's figures. A part the caller may not read is null, so a
 * Viewer without database access sees no backup count rather than zero.
 */
export const organizationOverviewSchema = z.object({
  backupsThisWeek: z
    .object({ count: z.number().int(), lastAt: z.date().nullable() })
    .nullable(),
  recentFunctionRuns: z.array(overviewFunctionRunSchema).nullable(),
  runsToday: z
    .object({
      /** Flow runs that failed or partly failed, and function runs that failed or timed out. */
      failed: z.number().int(),
      total: z.number().int(),
    })
    .nullable(),
  /** The first-run checklist: each step is done once it happened in this organization. */
  setup: z.object({
    hasQuery: z.boolean(),
    hasStore: z.boolean(),
    hasTeammates: z.boolean(),
  }),
});

export const organizationsContract = {
  auditLogs: apiContract
    .route({
      method: "GET",
      operationId: "organizations.auditLogs.list",
      path: "/api/organizations/{organizationId}/audit-logs",
      summary: "List organization audit logs",
    })
    .input(
      organizationPageInput.extend({
        /**
         * Keeps only actions starting with this text, such as `role.`.
         * Up to six prefixes separated by commas match any of them.
         */
        actionPrefix: z
          .string()
          .trim()
          .regex(AUDIT_ACTION_PREFIX_PATTERN)
          .optional(),
        /** Keeps events whose member (name or email) or target contains this. */
        query: z.string().trim().min(1).max(120).optional(),
      })
    )
    .output(paginatedDataEnvelope(auditLogSchema)),
  create: apiContract
    .route({
      method: "POST",
      operationId: "organizations.create",
      path: "/api/organizations",
      successStatus: 201,
      summary: "Create an organization",
    })
    .input(
      z.object({
        name: z.string().trim().min(2).max(80),
        slug: z.string().trim().max(80).optional(),
      })
    )
    .output(dataEnvelope(organizationSchema)),
  deletion: {
    cancel: apiContract
      .route({
        method: "DELETE",
        operationId: "organizations.deletion.cancel",
        path: "/api/organizations/{organizationId}/deletion",
        successStatus: 204,
        summary: "Cancel a scheduled organization deletion",
      })
      .input(organizationIdInput)
      .output(z.void()),
    schedule: apiContract
      .route({
        method: "POST",
        operationId: "organizations.deletion.schedule",
        path: "/api/organizations/{organizationId}/deletion",
        summary:
          "Schedule the organization to be deleted in 7 days (Owner only; confirm with its slug)",
      })
      .input(
        organizationIdInput.extend({
          confirmSlug: z.string().trim().min(1).max(80),
        })
      )
      .output(dataEnvelope(z.object({ deletionScheduledFor: z.date() }))),
  },
  invitations: {
    create: apiContract
      .route({
        method: "POST",
        operationId: "organizations.invitations.create",
        path: "/api/organizations/{organizationId}/invitations",
        successStatus: 201,
        summary: "Invite an organization member",
      })
      .input(
        organizationIdInput.extend({
          email: z.email().trim().max(254),
          /** The role it grants; Member when left out. Never Owner. */
          roleId: z.string().min(1).optional(),
        })
      )
      .output(dataEnvelope(createdInvitationSchema)),
    list: apiContract
      .route({
        method: "GET",
        operationId: "organizations.invitations.list",
        path: "/api/organizations/{organizationId}/invitations",
        summary: "List organization invitations",
      })
      .input(organizationPageInput)
      .output(paginatedDataEnvelope(invitationSchema)),
    renew: apiContract
      .route({
        method: "POST",
        operationId: "organizations.invitations.renew",
        path: "/api/organizations/{organizationId}/invitations/{invitationId}/renew",
        summary:
          "Give a pending or expired invitation a new 7-day link; the old link stops working",
      })
      .input(
        invitationIdInput.extend({
          /** Email the new link to the invitee. */
          send: z.boolean().default(false),
        })
      )
      .output(dataEnvelope(renewedInvitationSchema)),
    restore: apiContract
      .route({
        method: "POST",
        operationId: "organizations.invitations.restore",
        path: "/api/organizations/{organizationId}/invitations/{invitationId}/restore",
        successStatus: 204,
        summary: "Undo revoking an invitation that hasn't expired",
      })
      .input(invitationIdInput)
      .output(z.void()),
    revoke: apiContract
      .route({
        method: "DELETE",
        operationId: "organizations.invitations.revoke",
        path: "/api/organizations/{organizationId}/invitations/{invitationId}",
        successStatus: 204,
        summary: "Revoke an organization invitation",
      })
      .input(invitationIdInput)
      .output(z.void()),
  },
  list: apiContract
    .route({
      method: "GET",
      operationId: "organizations.list",
      path: "/api/organizations",
      summary: "List organizations for the current user",
    })
    .input(emptyInputSchema)
    .output(
      dataEnvelope(
        z.array(
          organizationSchema.extend({
            createdAt: z.date(),
            /** Set while the organization is scheduled to be deleted. */
            deletionScheduledFor: z.date().nullable(),
            memberCount: z.number().int(),
            storeCount: z.number().int(),
          })
        )
      )
    ),
  members: {
    list: apiContract
      .route({
        method: "GET",
        operationId: "organizations.members.list",
        path: "/api/organizations/{organizationId}/members",
        summary: "List organization members",
      })
      .input(
        organizationPageInput.extend({
          search: z.string().trim().max(320).optional(),
        })
      )
      .output(paginatedDataEnvelope(memberSchema)),
    remove: apiContract
      .route({
        method: "DELETE",
        operationId: "organizations.members.remove",
        path: "/api/organizations/{organizationId}/members/{membershipId}",
        successStatus: 204,
        summary: "Remove a member; they lose access at once",
      })
      .input(membershipIdInput)
      .output(z.void()),
    restore: apiContract
      .route({
        method: "POST",
        operationId: "organizations.members.restore",
        path: "/api/organizations/{organizationId}/members/{membershipId}/restore",
        successStatus: 204,
        summary: "Give a removed member their access back",
      })
      .input(membershipIdInput)
      .output(z.void()),
    updateRole: apiContract
      .route({
        method: "PATCH",
        operationId: "organizations.members.updateRole",
        path: "/api/organizations/{organizationId}/members/{membershipId}/role",
        successStatus: 204,
        summary: "Update an organization member role",
      })
      .input(membershipIdInput.extend({ roleId: z.string().min(1) }))
      .output(z.void()),
  },
  overview: apiContract
    .route({
      method: "GET",
      operationId: "organizations.overview",
      path: "/api/organizations/{organizationId}/overview",
      summary:
        "Summarize the organization for the dashboard: setup, today's runs, this week's backups and recent function runs",
    })
    .input(
      organizationIdInput.extend({
        /** The start of the caller's day, so "today" follows their time zone. */
        todaySince: z.coerce.date(),
        /** The start of the caller's week. */
        weekSince: z.coerce.date(),
      })
    )
    .output(dataEnvelope(organizationOverviewSchema)),
  permissions: apiContract
    .route({
      method: "GET",
      operationId: "organizations.permissions",
      path: "/api/organizations/{organizationId}/permissions",
      summary: "List the permissions the current user holds in an organization",
    })
    .input(organizationIdInput)
    .output(dataEnvelope(z.object({ permissions: z.array(z.string()) }))),
  roles: {
    create: apiContract
      .route({
        method: "POST",
        operationId: "organizations.roles.create",
        path: "/api/organizations/{organizationId}/roles",
        successStatus: 201,
        summary: "Create an organization role",
      })
      .input(organizationIdInput.extend(roleFieldsInput))
      .output(dataEnvelope(roleSchema)),
    delete: apiContract
      .route({
        method: "DELETE",
        operationId: "organizations.roles.delete",
        path: "/api/organizations/{organizationId}/roles/{roleId}",
        successStatus: 204,
        summary: "Delete a custom role nobody holds",
      })
      .input(roleIdInput)
      .output(z.void()),
    list: apiContract
      .route({
        method: "GET",
        operationId: "organizations.roles.list",
        path: "/api/organizations/{organizationId}/roles",
        summary: "List organization roles",
      })
      .input(organizationPageInput)
      .output(paginatedDataEnvelope(roleSchema)),
    update: apiContract
      .route({
        method: "PATCH",
        operationId: "organizations.roles.update",
        path: "/api/organizations/{organizationId}/roles/{roleId}",
        summary: "Rename a custom role and replace its permissions",
      })
      .input(roleIdInput.extend(roleFieldsInput))
      .output(dataEnvelope(roleSchema)),
  },
  update: apiContract
    .route({
      method: "PATCH",
      operationId: "organizations.update",
      path: "/api/organizations/{organizationId}",
      summary: "Rename an organization",
    })
    .input(
      organizationIdInput.extend({ name: z.string().trim().min(2).max(80) })
    )
    .output(dataEnvelope(organizationSchema.omit({ role: true }))),
};
