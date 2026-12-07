import { type Prisma, prisma, syncSystemRoles } from "@repo/database";

export const normalizeOrganizationSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const listOrganizationsForUser = (userId: string) =>
  prisma.organization.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      _count: {
        select: {
          memberships: { where: { status: "ACTIVE" } },
          shopifyStores: true,
        },
      },
      id: true,
      createdAt: true,
      deletionScheduledFor: true,
      memberships: {
        select: { role: { select: { name: true } } },
        take: 1,
        where: { userId },
      },
      name: true,
      slug: true,
    },
    where: {
      memberships: {
        some: { status: "ACTIVE", userId },
      },
    },
  });

export const createOrganizationForUser = async (input: {
  userId: string;
  name: string;
  slug: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const organization = await transaction.organization.create({
      data: {
        name: input.name.trim(),
        slug: normalizeOrganizationSlug(input.slug),
      },
      select: { id: true, name: true, slug: true },
    });

    const { Owner: ownerRole } = await syncSystemRoles(
      transaction,
      organization.id
    );

    await transaction.membership.create({
      data: {
        organizationId: organization.id,
        roleId: ownerRole.id,
        status: "ACTIVE",
        userId: input.userId,
      },
    });

    await transaction.auditLog.create({
      data: {
        action: "organization.created",
        actorId: input.userId,
        metadata: { name: organization.name, slug: organization.slug },
        organizationId: organization.id,
        targetId: organization.id,
        targetType: "Organization",
      },
    });

    return { ...organization, role: ownerRole.name };
  });

export const isUniqueConstraintError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2002";

export type OrganizationErrorCode =
  | "DELETION_NOT_SCHEDULED"
  | "ORGANIZATION_NOT_FOUND"
  | "SLUG_MISMATCH";

export class OrganizationError extends Error {
  readonly code: OrganizationErrorCode;

  constructor(code: OrganizationErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** How long a scheduled deletion waits, so it can be cancelled. */
export const ORGANIZATION_DELETION_DELAY_MS = 7 * 24 * 60 * 60 * 1000;

const organizationAudit = (
  transaction: Prisma.TransactionClient,
  input: {
    action: string;
    actorId: string;
    metadata?: Prisma.InputJsonValue;
    organizationId: string;
  }
) =>
  transaction.auditLog.create({
    data: {
      action: input.action,
      actorId: input.actorId,
      ...(input.metadata ? { metadata: input.metadata } : {}),
      organizationId: input.organizationId,
      targetId: input.organizationId,
      targetType: "Organization",
    },
  });

/** Renames an organization. Its slug, used in links, stays the same. */
export const updateOrganization = (input: {
  actorId: string;
  name: string;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const before = await transaction.organization.findUnique({
      select: { name: true },
      where: { id: input.organizationId },
    });
    if (!before) {
      throw new OrganizationError(
        "ORGANIZATION_NOT_FOUND",
        "Organization not found."
      );
    }
    const organization = await transaction.organization.update({
      data: { name: input.name.trim() },
      select: { id: true, name: true, slug: true },
      where: { id: input.organizationId },
    });
    if (before.name !== organization.name) {
      await organizationAudit(transaction, {
        action: "organization.renamed",
        actorId: input.actorId,
        metadata: { from: before.name, to: organization.name },
        organizationId: organization.id,
      });
    }
    return organization;
  });

/**
 * Schedules the organization to be deleted a week from now. The caller types
 * the slug to confirm. Until then everything keeps working and the deletion
 * can be cancelled; asking again keeps the first date.
 */
export const scheduleOrganizationDeletion = (input: {
  actorId: string;
  confirmSlug: string;
  now?: Date;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const organization = await transaction.organization.findUnique({
      select: { deletionScheduledFor: true, slug: true },
      where: { id: input.organizationId },
    });
    if (!organization) {
      throw new OrganizationError(
        "ORGANIZATION_NOT_FOUND",
        "Organization not found."
      );
    }
    if (input.confirmSlug.trim() !== organization.slug) {
      throw new OrganizationError(
        "SLUG_MISMATCH",
        "Type the organization's slug to confirm."
      );
    }
    if (organization.deletionScheduledFor) {
      return { deletionScheduledFor: organization.deletionScheduledFor };
    }
    const deletionScheduledFor = new Date(
      (input.now ?? new Date()).getTime() + ORGANIZATION_DELETION_DELAY_MS
    );
    await transaction.organization.update({
      data: { deletionScheduledFor },
      where: { id: input.organizationId },
    });
    await organizationAudit(transaction, {
      action: "organization.deletion_scheduled",
      actorId: input.actorId,
      metadata: { deletionScheduledFor: deletionScheduledFor.toISOString() },
      organizationId: input.organizationId,
    });
    return { deletionScheduledFor };
  });

export const cancelOrganizationDeletion = (input: {
  actorId: string;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const result = await transaction.organization.updateMany({
      data: { deletionScheduledFor: null },
      where: {
        deletionScheduledFor: { not: null },
        id: input.organizationId,
      },
    });
    if (result.count === 0) {
      throw new OrganizationError(
        "DELETION_NOT_SCHEDULED",
        "This organization isn't scheduled for deletion."
      );
    }
    await organizationAudit(transaction, {
      action: "organization.deletion_cancelled",
      actorId: input.actorId,
      organizationId: input.organizationId,
    });
  });

/** The stored files an organization owns: uploads, exports and backups. */
const storedObjectKeys = async (organizationId: string) => {
  const [assets, backups] = await Promise.all([
    prisma.fileAsset.findMany({
      select: { objectKey: true },
      where: { organizationId },
    }),
    prisma.databaseBackup.findMany({
      select: { objectKey: true },
      where: { objectKey: { not: null }, organizationId },
    }),
  ]);
  return [
    ...new Set(
      [...assets, ...backups].flatMap(({ objectKey }) =>
        objectKey ? [objectKey] : []
      )
    ),
  ];
};

/**
 * Deletes every organization whose deletion date has passed: first its stored
 * files (the ones on record, then everything in its storage folder, such as
 * flow checkpoints), then the organization with everything it owns. If a
 * file can't be deleted the organization is left for the next run, so
 * nothing is orphaned.
 */
export const deleteDueOrganizations = async (input: {
  deleteObject: (key: string) => Promise<void>;
  /** Deletes everything stored under the organization's own folder. */
  deleteOrganizationFolder: (organizationId: string) => Promise<void>;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  const due = await prisma.organization.findMany({
    select: { id: true },
    where: { deletionScheduledFor: { lte: now } },
  });
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const { id } of due) {
    try {
      for (const key of await storedObjectKeys(id)) {
        await input.deleteObject(key);
      }
      await input.deleteOrganizationFolder(id);
      await prisma.$transaction(async (transaction) => {
        await transaction.fileAsset.deleteMany({
          where: { organizationId: id },
        });
        // Deleting an organization cascades to what it owns. A cancel that
        // landed meanwhile keeps it.
        await transaction.organization.deleteMany({
          where: { deletionScheduledFor: { lte: now }, id },
        });
      });
      deleted.push(id);
    } catch {
      failed.push(id);
    }
  }
  return { deleted, failed };
};
