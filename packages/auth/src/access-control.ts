import {
  normalizePermissions,
  type PermissionInput,
} from "@repo/access-control";
import { authFeatureConfig } from "@repo/config";
import { type Prisma, prisma } from "@repo/database";
import { isRetryableTransactionConflict } from "@repo/database/transaction-conflicts";
import { cursorDate, decodeCursor, type PageInput, toPage } from "./pagination";

const OWNER_ROLE_NAME = "Owner";
const MAX_OWNER_UPDATE_ATTEMPTS = 3;

export type AccessControlErrorCode =
  | "LAST_OWNER_REQUIRED"
  | "MEMBERSHIP_NOT_FOUND"
  | "OWNER_CANNOT_BE_REMOVED"
  | "OWNER_ROLE_REQUIRES_OWNER"
  | "OWNER_UPDATE_CONFLICT"
  | "ROLE_CHANGED"
  | "ROLE_IN_USE"
  | "ROLE_NOT_FOUND"
  | "SELF_REMOVAL"
  | "SYSTEM_ROLE_LOCKED";

export class AccessControlError extends Error {
  readonly code: AccessControlErrorCode;

  constructor(code: AccessControlErrorCode) {
    super(code);
    this.code = code;
  }
}

const isSystemOwnerRole = (role?: { isSystem: boolean; name: string } | null) =>
  role?.isSystem === true && role.name === OWNER_ROLE_NAME;

interface UpdateMemberRoleInput {
  actorId: string;
  membershipId: string;
  organizationId: string;
  roleId: string;
}

const requireOwnerBoundaryActor = async (
  transaction: Prisma.TransactionClient,
  input: UpdateMemberRoleInput
) => {
  const authorizedActor = await transaction.user.findFirst({
    select: { id: true },
    where: {
      id: input.actorId,
      OR: [
        { isSuperAdmin: true },
        {
          memberships: {
            some: {
              organizationId: input.organizationId,
              role: { isSystem: true, name: OWNER_ROLE_NAME },
              status: "ACTIVE",
            },
          },
        },
      ],
      status: "ACTIVE",
    },
  });
  if (!authorizedActor) {
    throw new AccessControlError("OWNER_ROLE_REQUIRES_OWNER");
  }
};

const requireRemainingOwner = async (
  transaction: Prisma.TransactionClient,
  input: UpdateMemberRoleInput
) => {
  const remainingOwnerCount = await transaction.membership.count({
    where: {
      id: { not: input.membershipId },
      organizationId: input.organizationId,
      user: {
        status: "ACTIVE",
        ...(authFeatureConfig.requireEmailVerification
          ? { emailVerified: true }
          : {}),
      },
      role: { isSystem: true, name: OWNER_ROLE_NAME },
      status: "ACTIVE",
    },
  });
  if (remainingOwnerCount === 0) {
    throw new AccessControlError("LAST_OWNER_REQUIRED");
  }
};

const updateMemberRoleInTransaction = async (
  transaction: Prisma.TransactionClient,
  input: UpdateMemberRoleInput
) => {
  const role = await transaction.role.findFirst({
    select: { id: true, isSystem: true, name: true },
    where: { id: input.roleId, organizationId: input.organizationId },
  });
  if (!role) {
    throw new AccessControlError("ROLE_NOT_FOUND");
  }

  const membership = await transaction.membership.findFirst({
    select: {
      id: true,
      role: { select: { isSystem: true, name: true } },
    },
    where: {
      id: input.membershipId,
      organizationId: input.organizationId,
      status: "ACTIVE",
    },
  });
  if (!membership) {
    throw new AccessControlError("MEMBERSHIP_NOT_FOUND");
  }

  const membershipIsOwner = isSystemOwnerRole(membership.role);
  const targetRoleIsOwner = isSystemOwnerRole(role);
  if (membershipIsOwner !== targetRoleIsOwner) {
    await requireOwnerBoundaryActor(transaction, input);
  }
  if (membershipIsOwner && !targetRoleIsOwner) {
    await requireRemainingOwner(transaction, input);
  }

  const result = await transaction.membership.updateMany({
    data: { roleId: role.id },
    where: {
      id: input.membershipId,
      organizationId: input.organizationId,
      status: "ACTIVE",
    },
  });
  if (result.count === 0) {
    throw new AccessControlError("MEMBERSHIP_NOT_FOUND");
  }

  await transaction.auditLog.create({
    data: {
      action: "member.role_updated",
      actorId: input.actorId,
      metadata: { roleId: role.id, roleName: role.name },
      organizationId: input.organizationId,
      targetId: input.membershipId,
      targetType: "Membership",
    },
  });
};

export {
  isKnownPermission,
  MEMBER_PERMISSIONS,
  OWNER_PERMISSIONS,
  PERMISSION_CATALOG,
  type PermissionDefinition,
  type PermissionInput,
} from "@repo/access-control";
export { PaginationCursorError } from "./pagination";

/** A role as the API answers it; only active members count as its members. */
const ROLE_SELECT = {
  updatedAt: true,
  _count: {
    select: { memberships: { where: { status: "ACTIVE" as const } } },
  },
  description: true,
  id: true,
  isSystem: true,
  name: true,
  permissions: {
    orderBy: [{ module: "asc" as const }, { action: "asc" as const }],
    select: { action: true, module: true },
  },
} satisfies Prisma.RoleSelect;

export const listRoles = async (input: PageInput) => {
  const cursor = decodeCursor(input.cursor, "roles");
  const rows = await prisma.role.findMany({
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: ROLE_SELECT,
    take: input.limit + 1,
    where: {
      organizationId: input.organizationId,
      ...(cursor
        ? {
            OR: [
              { name: { gt: cursor.sort } },
              { id: { gt: cursor.id }, name: cursor.sort },
            ],
          }
        : {}),
    },
  });
  return toPage(rows, input.limit, (role) => ({
    id: role.id,
    kind: "roles",
    sort: role.name,
  }));
};

export const createRole = (input: {
  organizationId: string;
  name: string;
  description?: string;
  permissions: PermissionInput[];
  actorId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const permissions = normalizePermissions(input.permissions);
    const role = await transaction.role.create({
      data: {
        description: input.description?.trim() || null,
        name: input.name.trim(),
        organizationId: input.organizationId,
        permissions: { createMany: { data: permissions } },
      },
      select: ROLE_SELECT,
    });

    const permissionMetadata = permissions.map(({ module, action }) => ({
      action,
      module,
    }));

    await transaction.auditLog.create({
      data: {
        action: "role.created",
        actorId: input.actorId,
        metadata: { name: role.name, permissions: permissionMetadata },
        organizationId: input.organizationId,
        targetId: role.id,
        targetType: "Role",
      },
    });

    return role;
  });

export const listMembers = async (input: PageInput & { search?: string }) => {
  const needle = input.search?.trim().replace(/[\\%_]/g, "\\$&");
  const match = { contains: needle ?? "", mode: "insensitive" as const };
  const cursor = decodeCursor(input.cursor, "members");
  const cursorCreatedAt = cursor ? cursorDate(cursor.sort) : undefined;
  const rows = await prisma.membership.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: {
      createdAt: true,
      id: true,
      role: { select: { id: true, name: true } },
      status: true,
      user: {
        select: {
          email: true,
          id: true,
          name: true,
          // The latest session says when they last used the app.
          sessions: {
            orderBy: { updatedAt: "desc" },
            select: { updatedAt: true },
            take: 1,
          },
        },
      },
    },
    take: input.limit + 1,
    where: {
      organizationId: input.organizationId,
      status: "ACTIVE",
      ...(needle ? { user: { OR: [{ name: match }, { email: match }] } } : {}),
      ...(cursor && cursorCreatedAt
        ? {
            OR: [
              { createdAt: { gt: cursorCreatedAt } },
              { createdAt: cursorCreatedAt, id: { gt: cursor.id } },
            ],
          }
        : {}),
    },
  });
  const page = toPage(rows, input.limit, (membership) => ({
    id: membership.id,
    kind: "members",
    sort: membership.createdAt.toISOString(),
  }));
  return {
    ...page,
    items: page.items.map(({ user: { sessions, ...user }, ...membership }) => ({
      ...membership,
      lastActiveAt: sessions[0]?.updatedAt ?? null,
      user,
    })),
  };
};

export const updateMemberRole = async (input: UpdateMemberRoleInput) => {
  for (let attempt = 1; attempt <= MAX_OWNER_UPDATE_ATTEMPTS; attempt += 1) {
    try {
      return await prisma.$transaction(
        (transaction) => updateMemberRoleInTransaction(transaction, input),
        { isolationLevel: "Serializable" }
      );
    } catch (error) {
      if (!isRetryableTransactionConflict(error)) {
        throw error;
      }
      if (attempt === MAX_OWNER_UPDATE_ATTEMPTS) {
        throw new AccessControlError("OWNER_UPDATE_CONFLICT");
      }
    }
  }
};

/** Metadata that names an event's target, as the audit log shows it. */
const AUDIT_SEARCH_FIELDS = [
  "connectionName",
  "email",
  "flowName",
  "name",
  "roleName",
  "shopDomain",
  "to",
] as const;

export const listAuditLogs = async (
  input: PageInput & {
    /**
     * Keeps only actions that start with this text, such as `role.`. Several
     * prefixes separated by commas match an action that starts with any.
     */
    actionPrefix?: string;
    /** Keeps events whose member, target id, or named target contains this. */
    query?: string;
  }
) => {
  const cursor = decodeCursor(input.cursor, "audit-logs");
  const cursorCreatedAt = cursor ? cursorDate(cursor.sort) : undefined;
  const prefixes = (input.actionPrefix ?? "").split(",").filter(Boolean);
  const conditions: Prisma.AuditLogWhereInput[] = [];
  if (prefixes.length > 0) {
    conditions.push({
      OR: prefixes.map((prefix) => ({ action: { startsWith: prefix } })),
    });
  }
  const query = input.query?.trim();
  if (query) {
    const contains = { contains: query, mode: "insensitive" as const };
    conditions.push({
      OR: [
        { actor: { name: contains } },
        { actor: { email: contains } },
        { targetId: contains },
        { targetType: contains },
        ...AUDIT_SEARCH_FIELDS.map((field) => ({
          metadata: {
            mode: "insensitive" as const,
            path: [field],
            string_contains: query,
          },
        })),
      ],
    });
  }
  if (cursor && cursorCreatedAt) {
    conditions.push({
      OR: [
        { createdAt: { lt: cursorCreatedAt } },
        { createdAt: cursorCreatedAt, id: { lt: cursor.id } },
      ],
    });
  }
  const rows = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      action: true,
      actor: { select: { email: true, name: true } },
      createdAt: true,
      id: true,
      metadata: true,
      targetId: true,
      targetType: true,
    },
    take: input.limit + 1,
    where: {
      organizationId: input.organizationId,
      ...(conditions.length > 0 ? { AND: conditions } : {}),
    },
  });
  return toPage(rows, input.limit, (auditLog) => ({
    id: auditLog.id,
    kind: "audit-logs",
    sort: auditLog.createdAt.toISOString(),
  }));
};

const findCustomRole = async (
  transaction: Prisma.TransactionClient,
  input: { organizationId: string; roleId: string; expectedUpdatedAt?: string }
) => {
  await transaction.$queryRaw`SELECT id FROM "role" WHERE id = ${input.roleId} AND "organizationId" = ${input.organizationId} FOR UPDATE`;
  const role = await transaction.role.findFirst({
    select: {
      _count: {
        select: { memberships: { where: { status: "ACTIVE" } } },
      },
      id: true,
      updatedAt: true,
      isSystem: true,
      name: true,
    },
    where: { id: input.roleId, organizationId: input.organizationId },
  });
  if (!role) {
    throw new AccessControlError("ROLE_NOT_FOUND");
  }
  if (role.isSystem) {
    throw new AccessControlError("SYSTEM_ROLE_LOCKED");
  }
  if (
    input.expectedUpdatedAt &&
    input.expectedUpdatedAt !== role.updatedAt.toISOString()
  ) {
    throw new AccessControlError("ROLE_CHANGED");
  }
  return role;
};

/**
 * Renames a custom role and replaces its permissions. Everyone with the role
 * gets the new permissions on their next request. System roles are fixed.
 */
export const updateRole = (input: {
  actorId: string;
  description?: string;
  name: string;
  organizationId: string;
  permissions: PermissionInput[];
  roleId: string;
  expectedUpdatedAt?: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const current = await findCustomRole(transaction, input);
    const permissions = normalizePermissions(input.permissions);
    await transaction.rolePermission.deleteMany({
      where: { roleId: input.roleId },
    });
    const role = await transaction.role.update({
      data: {
        updatedAt: new Date(
          Math.max(Date.now(), current.updatedAt.getTime() + 1)
        ),
        description: input.description?.trim() || null,
        name: input.name.trim(),
        permissions: { createMany: { data: permissions } },
      },
      select: ROLE_SELECT,
      where: { id: input.roleId },
    });
    await transaction.auditLog.create({
      data: {
        action: "role.updated",
        actorId: input.actorId,
        metadata: {
          name: role.name,
          permissions: permissions.map(({ action, module }) => ({
            action,
            module,
          })),
        },
        organizationId: input.organizationId,
        targetId: role.id,
        targetType: "Role",
      },
    });
    return role;
  });

/**
 * Deletes a custom role nobody holds. Members with the role must be moved to
 * another role first, so nobody is left without permissions by surprise.
 */
export const deleteRole = (input: {
  actorId: string;
  organizationId: string;
  roleId: string;
  expectedUpdatedAt?: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const role = await findCustomRole(transaction, input);
    if (role._count.memberships > 0) {
      throw new AccessControlError("ROLE_IN_USE");
    }
    const references = {
      organizationId: input.organizationId,
      roleId: role.id,
    };
    if (
      await transaction.invitation.findFirst({
        where: {
          ...references,
          OR: [
            { status: "PENDING", expiresAt: { gt: new Date() } },
            { deliveryUntil: { gt: new Date() } },
          ],
        },
        select: { id: true },
      })
    ) {
      throw new AccessControlError("ROLE_IN_USE");
    }
    await transaction.membership.updateMany({
      where: { ...references, status: "DISABLED" },
      data: { roleId: null },
    });
    await transaction.invitation.updateMany({
      where: references,
      data: { roleId: null, roleNameSnapshot: role.name },
    });
    await transaction.role.delete({ where: { id: role.id } });
    await transaction.auditLog.create({
      data: {
        action: "role.deleted",
        actorId: input.actorId,
        metadata: { name: role.name },
        organizationId: input.organizationId,
        targetId: role.id,
        targetType: "Role",
      },
    });
  });

/**
 * Removes a member: their membership is disabled, so they lose access to the
 * organization at once, and it can be restored. Owners can't be removed (make
 * them another role first), and nobody removes themselves here.
 */
export const removeMember = (input: {
  actorId: string;
  membershipId: string;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM membership WHERE id=${input.membershipId} AND "organizationId"=${input.organizationId} FOR UPDATE`;
    const membership = await transaction.membership.findFirst({
      select: {
        id: true,
        role: { select: { isSystem: true, name: true } },
        user: { select: { email: true, id: true, name: true } },
      },
      where: {
        id: input.membershipId,
        organizationId: input.organizationId,
        status: "ACTIVE",
      },
    });
    if (!membership) {
      throw new AccessControlError("MEMBERSHIP_NOT_FOUND");
    }
    if (membership.user.id === input.actorId) {
      throw new AccessControlError("SELF_REMOVAL");
    }
    if (isSystemOwnerRole(membership.role)) {
      throw new AccessControlError("OWNER_CANNOT_BE_REMOVED");
    }
    await transaction.membership.update({
      data: { status: "DISABLED" },
      where: { id: membership.id },
    });
    await transaction.auditLog.create({
      data: {
        action: "member.removed",
        actorId: input.actorId,
        metadata: { email: membership.user.email, name: membership.user.name },
        organizationId: input.organizationId,
        targetId: membership.id,
        targetType: "Membership",
      },
    });
  });

/** Gives a removed member their access back, with the role they had. */
export const restoreMember = (input: {
  actorId: string;
  membershipId: string;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    await transaction.$queryRaw`SELECT id FROM membership WHERE id=${input.membershipId} AND "organizationId"=${input.organizationId} FOR UPDATE`;
    const membership = await transaction.membership.findFirst({
      select: {
        id: true,
        role: { select: { isSystem: true, name: true } },
        user: { select: { email: true, name: true } },
      },
      where: {
        id: input.membershipId,
        organizationId: input.organizationId,
        status: "DISABLED",
      },
    });
    if (!membership) {
      throw new AccessControlError("MEMBERSHIP_NOT_FOUND");
    }
    // Only removable members can be restored, so never an Owner.
    if (isSystemOwnerRole(membership.role)) {
      throw new AccessControlError("OWNER_CANNOT_BE_REMOVED");
    }
    await transaction.membership.update({
      data: { status: "ACTIVE" },
      where: { id: membership.id },
    });
    await transaction.auditLog.create({
      data: {
        action: "member.restored",
        actorId: input.actorId,
        metadata: { email: membership.user.email, name: membership.user.name },
        organizationId: input.organizationId,
        targetId: membership.id,
        targetType: "Membership",
      },
    });
  });

/** How long audit events are kept. */
export const AUDIT_LOG_RETENTION_DAYS = 400;

/** Deletes audit events older than the retention period. */
export const purgeExpiredAuditLogs = async (now = new Date()) => {
  const before = new Date(
    now.getTime() - AUDIT_LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000
  );
  const result = await prisma.auditLog.deleteMany({
    where: { createdAt: { lt: before } },
  });
  return result.count;
};
