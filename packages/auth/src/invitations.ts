import { createHash, randomBytes } from "node:crypto";
import { authFeatureConfig } from "@repo/config";
import { type Prisma, prisma, syncSystemRoles } from "@repo/database";
import { cursorDate, decodeCursor, type PageInput, toPage } from "./pagination";

export type InvitationErrorCode =
  | "INVITATION_DELIVERY_FAILED"
  | "INVITATION_SESSION_INVALID"
  | "INVITATION_NOT_FOUND"
  | "INVITATION_NOT_PENDING"
  | "INVITATION_EXPIRED"
  | "INVITATION_EMAIL_MISMATCH"
  | "INVITATION_ROLE_INVALID";

export class InvitationError extends Error {
  readonly code: InvitationErrorCode;

  constructor(code: InvitationErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export const normalizeInvitationEmail = (email: string) =>
  email.trim().toLowerCase();

export const hashInvitationToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export const createInvitationToken = () =>
  randomBytes(32).toString("base64url");

export const listInvitations = async (input: PageInput) => {
  const cursor = decodeCursor(input.cursor, "invitations");
  const cursorCreatedAt = cursor ? cursorDate(cursor.sort) : undefined;
  await prisma.invitation.updateMany({
    data: { status: "EXPIRED" },
    where: {
      expiresAt: { lte: new Date() },
      OR: [{ deliveryUntil: null }, { deliveryUntil: { lte: new Date() } }],
      organizationId: input.organizationId,
      status: "PENDING",
    },
  });
  const rows = await prisma.invitation.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      createdAt: true,
      email: true,
      expiresAt: true,
      id: true,
      roleNameSnapshot: true,
      invitedBy: { select: { name: true } },
      role: { select: { id: true, name: true } },
      status: true,
    },
    take: input.limit + 1,
    where: {
      organizationId: input.organizationId,
      ...(cursor && cursorCreatedAt
        ? {
            OR: [
              { createdAt: { lt: cursorCreatedAt } },
              { createdAt: cursorCreatedAt, id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
  });
  return toPage(rows, input.limit, (invitation) => ({
    id: invitation.id,
    kind: "invitations",
    sort: invitation.createdAt.toISOString(),
  }));
};

/**
 * The role an invitation grants: the one asked for, or Member. Never Owner,
 * since ownership is handed over from the members table, not by email.
 */
const invitationRoleId = async (
  transaction: Prisma.TransactionClient,
  input: { organizationId: string; roleId?: string }
) => {
  if (input.roleId) {
    const role = await transaction.role.findFirst({
      select: { id: true, isSystem: true, name: true },
      where: { id: input.roleId, organizationId: input.organizationId },
    });
    if (!role || (role.isSystem && role.name === "Owner")) {
      throw new InvitationError(
        "INVITATION_ROLE_INVALID",
        "Choose a role this organization has, other than Owner."
      );
    }
    return role.id;
  }
  const member = await transaction.role.findUnique({
    select: { id: true },
    where: {
      organizationId_name: {
        name: "Member",
        organizationId: input.organizationId,
      },
    },
  });
  if (member) {
    return member.id;
  }
  const roles = await syncSystemRoles(transaction, input.organizationId);
  return roles.Member.id;
};

// Older rows may still appear in invitation history after a new invite is created.
async function requireLatestInvitation(
  tx: Prisma.TransactionClient,
  id: string,
  organizationId: string
) {
  const latest = await tx.$queryRaw<{ id: string }[]>`
    SELECT other.id FROM invitation target
    JOIN invitation other ON other."organizationId"=target."organizationId"
      AND lower(other.email)=lower(target.email)
    WHERE target.id=${id} AND target."organizationId"=${organizationId}
    ORDER BY other."createdAt" DESC, other.id DESC LIMIT 1
  `;
  if (latest[0]?.id !== id) {
    throw new InvitationError(
      "INVITATION_NOT_PENDING",
      "This invitation was replaced. Refresh and use the latest one."
    );
  }
}

const clearDelivery = { deliveryHash: null, deliveryUntil: null };
const reserve = (hash: string) => ({
  deliveryHash: hash,
  deliveryUntil: new Date(Date.now() + 600_000),
});

// Only the latest in-flight send may replace a delivered link. No network I/O holds a DB connection.
export async function finishDelivery(
  id: string,
  token: string,
  delivered: boolean,
  replacement: { expiresAt: Date; roleId?: string; invitedById?: string }
) {
  const hash = hashInvitationToken(token);
  const now = new Date();
  if (replacement.expiresAt <= now) {
    throw new InvitationError("INVITATION_EXPIRED", "Invitation has expired.");
  }
  const result = await prisma.$transaction(async (tx) => {
    const target = await tx.invitation.findUnique({
      where: { id },
      select: { organizationId: true },
    });
    if (!target) {
      throw new InvitationError(
        "INVITATION_NOT_FOUND",
        "Invitation not found."
      );
    }
    await requireLatestInvitation(tx, id, target.organizationId);
    const changed = await tx.invitation.updateMany({
      where: {
        id,
        status: { in: ["PENDING", "EXPIRED"] },
        deliveryHash: hash,
        deliveryUntil: { gt: now },
        roleId: { not: null },
      },
      data: delivered
        ? {
            ...clearDelivery,
            ...replacement,
            status: "PENDING",
            tokenHash: hash,
          }
        : clearDelivery,
    });
    if (changed.count && !delivered) {
      await tx.auditLog.create({
        data: {
          action: "invitation.resend_failed",
          organizationId: target.organizationId,
          targetType: "Invitation",
          targetId: id,
          actorId: replacement.invitedById ?? null,
        },
      });
    }
    return changed;
  });
  if (!result.count) {
    throw new InvitationError(
      "INVITATION_NOT_PENDING",
      "This invitation changed. Refresh and try again."
    );
  }
  if (!delivered) {
    throw new InvitationError(
      "INVITATION_DELIVERY_FAILED",
      "Email delivery failed. The previous link was not replaced. Use Copy link to share a new one."
    );
  }
}

export const createInvitation = async (input: {
  organizationId: string;
  email: string;
  invitedById: string;
  deferDelivery?: boolean;
  expiresAt: Date;
  /** Defaults to Member. */
  roleId?: string;
}) => {
  const token = createInvitationToken();
  const email = normalizeInvitationEmail(input.email);

  const persistInvitation = () =>
    prisma.$transaction(async (transaction) => {
      const organization = await transaction.organization.findUniqueOrThrow({
        select: { name: true },
        where: { id: input.organizationId },
      });
      const roleId = await invitationRoleId(transaction, input);

      const pending = await transaction.invitation.findFirst({
        select: { id: true, tokenHash: true },
        where: {
          email,
          organizationId: input.organizationId,
          status: "PENDING",
        },
      });

      const data = {
        expiresAt: input.expiresAt,
        invitedById: input.invitedById,
        roleId,
        tokenHash: hashInvitationToken(token),
      };
      const deferred = Boolean(pending && input.deferDelivery);
      const created = pending
        ? await transaction.invitation.update({
            data: deferred
              ? reserve(data.tokenHash)
              : { ...data, ...clearDelivery },
            where: {
              id: pending.id,
              status: "PENDING",
              tokenHash: pending.tokenHash,
            },
          })
        : await transaction.invitation.create({
            data: { ...data, email, organizationId: input.organizationId },
          });

      await transaction.auditLog.create({
        data: {
          action: "invitation.created",
          actorId: input.invitedById,
          metadata: {
            email,
            expiresAt: input.expiresAt.toISOString(),
            roleId,
          },
          organizationId: input.organizationId,
          targetId: created.id,
          targetType: "Invitation",
        },
      });

      return {
        invitation: created,
        organizationName: organization.name,
        replacement: deferred
          ? {
              roleId,
              invitedById: input.invitedById,
              expiresAt: input.expiresAt,
            }
          : null,
      };
    });

  const result = await persistInvitation()
    .catch((error: unknown) => {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      return persistInvitation();
    })
    .catch((error: unknown) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "P2025"
      ) {
        throw new InvitationError(
          "INVITATION_NOT_PENDING",
          "Invitation changed. Refresh and try again."
        );
      }
      throw error;
    });

  return { ...result, token };
};

const isUniqueConstraintError = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === "P2002";

export const revokeInvitation = (input: {
  organizationId: string;
  invitationId: string;
  actorId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    const result = await transaction.invitation.updateMany({
      data: { ...clearDelivery, revokedAt: new Date(), status: "REVOKED" },
      where: {
        id: input.invitationId,
        organizationId: input.organizationId,
        status: "PENDING",
      },
    });
    if (result.count === 0) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Pending invitation not found."
      );
    }

    await transaction.auditLog.create({
      data: {
        action: "invitation.revoked",
        actorId: input.actorId,
        organizationId: input.organizationId,
        targetId: input.invitationId,
        targetType: "Invitation",
      },
    });
  });

/**
 * Gives a pending or expired invitation a new link that lasts until
 * `expiresAt`. Tokens are stored hashed, so the old link stops working and
 * the new token is only known to the caller, who copies or emails it.
 */
export const renewInvitation = async (input: {
  deferDelivery?: boolean;
  actorId: string;
  expiresAt: Date;
  invitationId: string;
  organizationId: string;
}) => {
  const token = createInvitationToken();
  const result = await prisma.$transaction(async (transaction) => {
    const invitation = await transaction.invitation.findFirst({
      select: {
        email: true,
        id: true,
        tokenHash: true,
        roleId: true,
        organization: { select: { name: true } },
        role: { select: { name: true } },
      },
      where: {
        id: input.invitationId,
        organizationId: input.organizationId,
        status: { in: ["PENDING", "EXPIRED"] },
      },
    });
    if (!invitation) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Pending invitation not found."
      );
    }
    if (!invitation.roleId) {
      throw new InvitationError(
        "INVITATION_ROLE_INVALID",
        "Choose a current role and invite this person again."
      );
    }
    await requireLatestInvitation(
      transaction,
      invitation.id,
      input.organizationId
    );
    const hash = hashInvitationToken(token);
    const changed = await transaction.invitation.updateMany({
      data: input.deferDelivery
        ? reserve(hash)
        : {
            ...clearDelivery,
            expiresAt: input.expiresAt,
            status: "PENDING",
            tokenHash: hash,
          },
      where: {
        id: invitation.id,
        tokenHash: invitation.tokenHash,
        roleId: invitation.roleId,
        status: { in: ["PENDING", "EXPIRED"] },
      },
    });
    if (!changed.count) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Invitation changed. Refresh and try again."
      );
    }
    await transaction.auditLog.create({
      data: {
        action: "invitation.renewed",
        actorId: input.actorId,
        metadata: {
          email: invitation.email,
          expiresAt: input.expiresAt.toISOString(),
        },
        organizationId: input.organizationId,
        targetId: invitation.id,
        targetType: "Invitation",
      },
    });
    return {
      email: invitation.email,
      organizationName: invitation.organization.name,
      roleName: invitation.role?.name ?? null,
    };
  });
  return { ...result, token };
};

/**
 * Undoes a revoke: the invitation and its link work again until they expire.
 * An invitation that expired meanwhile stays revoked; send a new one.
 */
export const restoreInvitation = (input: {
  actorId: string;
  invitationId: string;
  now?: Date;
  organizationId: string;
}) =>
  prisma.$transaction(async (transaction) => {
    await requireLatestInvitation(
      transaction,
      input.invitationId,
      input.organizationId
    );
    const result = await transaction.invitation.updateMany({
      data: { revokedAt: null, status: "PENDING" },
      where: {
        expiresAt: { gt: input.now ?? new Date() },
        id: input.invitationId,
        organizationId: input.organizationId,
        roleId: { not: null },
        status: "REVOKED",
      },
    });
    if (result.count === 0) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "This invitation can no longer be restored."
      );
    }
    await transaction.auditLog.create({
      data: {
        action: "invitation.restored",
        actorId: input.actorId,
        organizationId: input.organizationId,
        targetId: input.invitationId,
        targetType: "Invitation",
      },
    });
  });

/**
 * What the holder of an invitation link may see before accepting: the
 * organization, who invited them, the role it grants and when it lapses.
 * A pending invitation past its expiry reads as expired.
 */
export const previewInvitation = async (input: {
  token: string;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  const invitation = await prisma.invitation.findUnique({
    select: {
      acceptedAt: true,
      email: true,
      expiresAt: true,
      invitedBy: { select: { name: true } },
      organization: {
        select: {
          _count: {
            select: { shopifyStores: { where: { status: "CONNECTED" } } },
          },
          id: true,
          name: true,
        },
      },
      role: { select: { name: true } },
      status: true,
    },
    where: { tokenHash: hashInvitationToken(input.token) },
  });
  if (!invitation) {
    throw new InvitationError("INVITATION_NOT_FOUND", "Invitation not found.");
  }
  const lapsed = invitation.status === "PENDING" && invitation.expiresAt <= now;
  return {
    acceptedAt: invitation.acceptedAt,
    connectedStoreCount: invitation.organization._count.shopifyStores,
    email: invitation.email,
    expiresAt: invitation.expiresAt,
    invitedBy: invitation.invitedBy,
    organization: {
      id: invitation.organization.id,
      name: invitation.organization.name,
    },
    role: invitation.role,
    status: lapsed ? ("EXPIRED" as const) : invitation.status,
  };
};

/** Which invitation to act on: the one an invite link names, or one by id. */
type InvitationKey = { token: string } | { invitationId: string };

const invitationWhere = (key: InvitationKey) =>
  "token" in key
    ? { tokenHash: hashInvitationToken(key.token) }
    : { id: key.invitationId };

type Recipient = InvitationKey & {
  userId: string;
  sessionId: string;
  userEmail: string;
  now?: Date;
};
async function verifyRecipient(
  transaction: Prisma.TransactionClient,
  input: Recipient,
  invitation: {
    email: string;
    roleId: string | null;
    role: { isSystem: boolean; name: string } | null;
  },
  now: Date
) {
  if (
    !invitation.roleId ||
    (invitation.role?.isSystem && invitation.role.name === "Owner")
  ) {
    throw new InvitationError(
      "INVITATION_ROLE_INVALID",
      "Ask an administrator for a new invitation."
    );
  }
  // Lock both records until membership is granted, including joins without a link.
  const sessions = await transaction.$queryRaw<{ id: string }[]>`
      SELECT s.id FROM "session" s JOIN "user" u ON u.id=s."userId"
      WHERE s.id=${input.sessionId} AND u.id=${input.userId}
        AND s."expiresAt" > ${now} AND u.status='ACTIVE'
        AND lower(u.email)=${invitation.email}
        AND (${"token" in input && !authFeatureConfig.requireEmailVerification} OR u."emailVerified")
      FOR SHARE OF s,u`;
  if (!sessions.length) {
    throw new InvitationError(
      "INVITATION_SESSION_INVALID",
      "Sign in again to accept this invitation."
    );
  }
}

export const acceptInvitation = async (input: Recipient) => {
  const now = input.now ?? new Date();
  const result = await prisma.$transaction(async (transaction) => {
    const invitation = await transaction.invitation.findUnique({
      select: {
        email: true,
        expiresAt: true,
        id: true,
        organization: { select: { name: true, slug: true } },
        organizationId: true,
        roleId: true,
        role: { select: { name: true, isSystem: true } },
        tokenHash: true,
        status: true,
      },
      where: invitationWhere(input),
    });

    if (!invitation) {
      throw new InvitationError(
        "INVITATION_NOT_FOUND",
        "Invitation not found."
      );
    }
    if (invitation.status === "EXPIRED") {
      return { kind: "expired" as const };
    }
    if (invitation.status !== "PENDING") {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Invitation is no longer pending."
      );
    }
    if (invitation.expiresAt <= now) {
      const transition = await transaction.invitation.updateMany({
        data: { status: "EXPIRED" },
        where: {
          tokenHash: invitation.tokenHash,
          expiresAt: { lte: now },
          id: invitation.id,
          status: "PENDING",
        },
      });
      if (transition.count === 0) {
        const current = await transaction.invitation.findUnique({
          select: { status: true },
          where: { id: invitation.id },
        });
        if (current?.status !== "EXPIRED") {
          throw new InvitationError(
            "INVITATION_NOT_PENDING",
            "Invitation is no longer pending."
          );
        }
      }
      return { kind: "expired" as const };
    }
    if (invitation.email !== normalizeInvitationEmail(input.userEmail)) {
      throw new InvitationError(
        "INVITATION_EMAIL_MISMATCH",
        "Sign in with the email address that was invited."
      );
    }

    await verifyRecipient(transaction, input, invitation, now);
    const transition = await transaction.invitation.updateMany({
      data: { ...clearDelivery, acceptedAt: now, status: "ACCEPTED" },
      where: {
        id: invitation.id,
        tokenHash: invitation.tokenHash,
        roleId: invitation.roleId,
        expiresAt: { gt: now },
        status: "PENDING",
      },
    });
    if (transition.count === 0) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Invitation is no longer pending."
      );
    }

    // An invitation must never replace the role of an active member (e.g.
    // demote an Owner). It may only create a membership or reactivate an
    // inactive one with the role it grants.
    await transaction.membership.upsert({
      create: {
        organizationId: invitation.organizationId,
        roleId: invitation.roleId,
        status: "ACTIVE",
        userId: input.userId,
      },
      update: {},
      where: {
        userId_organizationId: {
          organizationId: invitation.organizationId,
          userId: input.userId,
        },
      },
    });
    await transaction.membership.updateMany({
      data: { roleId: invitation.roleId, status: "ACTIVE" },
      where: {
        organizationId: invitation.organizationId,
        status: { not: "ACTIVE" },
        userId: input.userId,
      },
    });

    await transaction.auditLog.create({
      data: {
        action: "invitation.accepted",
        actorId: input.userId,
        metadata: { email: invitation.email },
        organizationId: invitation.organizationId,
        targetId: invitation.id,
        targetType: "Invitation",
      },
    });

    return {
      kind: "accepted" as const,
      organization: {
        id: invitation.organizationId,
        ...invitation.organization,
      },
    };
  });

  if (result.kind === "expired") {
    throw new InvitationError("INVITATION_EXPIRED", "Invitation has expired.");
  }
  return result.organization;
};

/**
 * Declines an invitation for whoever holds its link, and tells the person who
 * sent it. Answers who to tell, or null when nobody is left to tell.
 */
export const declineInvitation = async (input: {
  token: string;
  now?: Date;
}) => {
  const now = input.now ?? new Date();
  const invitation = await prisma.invitation.findUnique({
    select: {
      email: true,
      expiresAt: true,
      id: true,
      invitedBy: { select: { email: true, name: true } },
      organization: { select: { name: true } },
      organizationId: true,
      status: true,
    },
    where: { tokenHash: hashInvitationToken(input.token) },
  });
  if (!invitation) {
    throw new InvitationError("INVITATION_NOT_FOUND", "Invitation not found.");
  }
  if (invitation.status !== "PENDING") {
    throw new InvitationError(
      "INVITATION_NOT_PENDING",
      "Invitation is no longer pending."
    );
  }
  if (invitation.expiresAt <= now) {
    throw new InvitationError("INVITATION_EXPIRED", "Invitation has expired.");
  }
  await prisma.$transaction(async (transaction) => {
    const transition = await transaction.invitation.updateMany({
      data: { ...clearDelivery, status: "DECLINED" },
      where: {
        id: invitation.id,
        tokenHash: hashInvitationToken(input.token),
        expiresAt: { gt: now },
        status: "PENDING",
      },
    });
    if (transition.count === 0) {
      throw new InvitationError(
        "INVITATION_NOT_PENDING",
        "Invitation is no longer pending."
      );
    }
    await transaction.auditLog.create({
      data: {
        action: "invitation.declined",
        metadata: { email: invitation.email },
        organizationId: invitation.organizationId,
        targetId: invitation.id,
        targetType: "Invitation",
      },
    });
  });
  return {
    email: invitation.email,
    inviter: invitation.invitedBy,
    organizationName: invitation.organization.name,
  };
};

/** Open invitations sent to an email, newest first, for the setup screen. */
export const listInvitationsForEmail = (input: { email: string; now?: Date }) =>
  prisma.invitation.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      expiresAt: true,
      id: true,
      invitedBy: { select: { name: true } },
      organization: { select: { id: true, name: true } },
      role: { select: { name: true } },
    },
    where: {
      email: normalizeInvitationEmail(input.email),
      expiresAt: { gt: input.now ?? new Date() },
      status: "PENDING",
    },
  });
