import { isKnownPermission } from "@repo/access-control";
import {
  AccessControlError,
  deleteRole,
  removeMember,
  restoreMember,
  updateRole,
} from "@repo/auth/access-control";
import {
  finishDelivery,
  InvitationError,
  renewInvitation,
  restoreInvitation,
} from "@repo/auth/invitations";
import { keys } from "@repo/auth/keys";
import {
  cancelOrganizationDeletion,
  isUniqueConstraintError,
  OrganizationError,
  scheduleOrganizationDeletion,
  updateOrganization,
} from "@repo/auth/organizations";
import { prisma } from "@repo/database";
import { sendInvitationMail } from "@repo/mail";
import { ApiError } from "../errors";
import { requireOrganizationInvitationsEnabled } from "../feature-guards";
import { API_RATE_LIMITS, requireRateLimit } from "../rate-limit";
import { requireOrganizationPermission, requireUser } from "./authz";
import { os } from "./implementer";

export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const invitationErrorStatus = {
  INVITATION_DELIVERY_FAILED: 502,
  INVITATION_SESSION_INVALID: 401,
  INVITATION_EMAIL_MISMATCH: 403,
  INVITATION_EXPIRED: 410,
  INVITATION_NOT_FOUND: 404,
  INVITATION_NOT_PENDING: 409,
  INVITATION_ROLE_INVALID: 422,
} as const;

export const toInvitationApiError = (error: unknown) =>
  error instanceof InvitationError
    ? new ApiError(error.code, error.message, invitationErrorStatus[error.code])
    : error;

const accessErrors = {
  LAST_OWNER_REQUIRED: [
    409,
    "An organization must keep at least one active Owner.",
  ],
  MEMBERSHIP_NOT_FOUND: [404, "Member not found in this organization."],
  OWNER_CANNOT_BE_REMOVED: [
    409,
    "An Owner can't be removed. Give them another role first.",
  ],
  OWNER_ROLE_REQUIRES_OWNER: [
    403,
    "Only an Owner or super admin can assign or remove the Owner role.",
  ],
  OWNER_UPDATE_CONFLICT: [
    409,
    "The Owner role changed concurrently. Please retry.",
  ],
  ROLE_CHANGED: [409, "This role has changed. Reload it before trying again."],
  ROLE_IN_USE: [
    409,
    "Reassign members and revoke pending invitations for this role before deleting it.",
  ],
  ROLE_NOT_FOUND: [404, "Role not found in this organization."],
  SELF_REMOVAL: [409, "You can't remove yourself from the organization."],
  SYSTEM_ROLE_LOCKED: [409, "System roles can't be changed."],
} as const satisfies Record<
  AccessControlError["code"],
  readonly [number, string]
>;

const toAccessApiError = (error: unknown) => {
  if (!(error instanceof AccessControlError)) {
    return error;
  }
  const [status, message] = accessErrors[error.code];
  return new ApiError(error.code, message, status);
};

const organizationErrorStatus = {
  DELETION_NOT_SCHEDULED: 409,
  ORGANIZATION_NOT_FOUND: 404,
  SLUG_MISMATCH: 422,
} as const;

const toOrganizationApiError = (error: unknown) =>
  error instanceof OrganizationError
    ? new ApiError(
        error.code,
        error.message,
        organizationErrorStatus[error.code]
      )
    : error;

/** Runs a domain call, turning its known errors into API errors. */
const mapErrors = async <T>(
  run: () => Promise<T>,
  toApiError: (error: unknown) => unknown
) => {
  try {
    return await run();
  } catch (error) {
    throw toApiError(error);
  }
};

/** Only an active Owner may delete the organization or call it off. */
const requireOrganizationOwner = async (
  userId: string,
  organizationId: string
) => {
  const membership = await prisma.membership.findUnique({
    select: { role: { select: { isSystem: true, name: true } }, status: true },
    where: { userId_organizationId: { organizationId, userId } },
  });
  const isOwner =
    membership?.status === "ACTIVE" &&
    membership.role?.isSystem === true &&
    membership.role.name === "Owner";
  if (!isOwner) {
    throw new ApiError(
      "FORBIDDEN",
      "Only an Owner can delete the organization.",
      403
    );
  }
};

export const updateOrganizationHandler = os.organizations.update.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "organization",
      "update"
    );
    const organization = await mapErrors(
      () =>
        updateOrganization({
          actorId: user.id,
          name: input.name,
          organizationId: input.organizationId,
        }),
      toOrganizationApiError
    );
    return { data: organization };
  }
);

export const organizationDeletion = {
  cancel: os.organizations.deletion.cancel.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      await requireOrganizationOwner(user.id, input.organizationId);
      await mapErrors(
        () =>
          cancelOrganizationDeletion({
            actorId: user.id,
            organizationId: input.organizationId,
          }),
        toOrganizationApiError
      );
    }
  ),
  schedule: os.organizations.deletion.schedule.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      await requireOrganizationOwner(user.id, input.organizationId);
      const result = await mapErrors(
        () =>
          scheduleOrganizationDeletion({
            actorId: user.id,
            confirmSlug: input.confirmSlug,
            organizationId: input.organizationId,
          }),
        toOrganizationApiError
      );
      return { data: result };
    }
  ),
};

export const renewOrganizationInvitation =
  os.organizations.invitations.renew.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "invite"
    );
    await requireRateLimit(
      `invitations.create:user:${user.id}`,
      API_RATE_LIMITS.invitationCreate
    );
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const renewed = await mapErrors(
      () =>
        renewInvitation({
          deferDelivery: input.send,
          actorId: user.id,
          expiresAt,
          invitationId: input.invitationId,
          organizationId: input.organizationId,
        }),
      toInvitationApiError
    );
    const acceptUrl = new URL(
      `/invite/${renewed.token}`,
      keys().NEXT_PUBLIC_APP_URL
    ).toString();
    let delivery: "sent" | "failed" | "not_sent" = "not_sent";
    if (input.send) {
      try {
        await sendInvitationMail({
          inviterName: user.name,
          inviteUrl: acceptUrl,
          organizationName: renewed.organizationName,
          to: renewed.email,
        });
        delivery = "sent";
      } catch (error) {
        delivery = "failed";
        context.logger.error("invitation.delivery_failed", {
          invitationId: input.invitationId,
          message:
            error instanceof Error ? error.message : "Unknown mail error",
        });
      }
      await mapErrors(
        () =>
          finishDelivery(
            input.invitationId,
            renewed.token,
            delivery === "sent",
            { expiresAt }
          ),
        toInvitationApiError
      );
    }
    return {
      data: {
        acceptUrl,
        delivery,
        email: renewed.email,
        expiresAt,
        id: input.invitationId,
      },
    };
  });

export const restoreOrganizationInvitation =
  os.organizations.invitations.restore.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "invite"
    );
    await mapErrors(
      () =>
        restoreInvitation({
          actorId: user.id,
          invitationId: input.invitationId,
          organizationId: input.organizationId,
        }),
      toInvitationApiError
    );
  });

export const memberRemoval = {
  remove: os.organizations.members.remove.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      await requireOrganizationPermission(
        user.id,
        input.organizationId,
        "members",
        "manage"
      );
      await mapErrors(
        () =>
          removeMember({
            actorId: user.id,
            membershipId: input.membershipId,
            organizationId: input.organizationId,
          }),
        toAccessApiError
      );
    }
  ),
  restore: os.organizations.members.restore.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      await requireOrganizationPermission(
        user.id,
        input.organizationId,
        "members",
        "manage"
      );
      await mapErrors(
        () =>
          restoreMember({
            actorId: user.id,
            membershipId: input.membershipId,
            organizationId: input.organizationId,
          }),
        toAccessApiError
      );
    }
  ),
};

export const roleEditing = {
  delete: os.organizations.roles.delete.handler(async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "roles",
      "manage"
    );
    await mapErrors(
      () =>
        deleteRole({
          actorId: user.id,
          organizationId: input.organizationId,
          ...(input.expectedUpdatedAt
            ? { expectedUpdatedAt: input.expectedUpdatedAt }
            : {}),
          roleId: input.roleId,
        }),
      toAccessApiError
    );
  }),
  update: os.organizations.roles.update.handler(async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "roles",
      "manage"
    );
    if (!input.permissions.every(isKnownPermission)) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "One or more permissions are unknown.",
        422
      );
    }
    const role = await mapErrors(
      () =>
        updateRole({
          actorId: user.id,
          name: input.name,
          organizationId: input.organizationId,
          permissions: input.permissions,
          ...(input.expectedUpdatedAt
            ? { expectedUpdatedAt: input.expectedUpdatedAt }
            : {}),
          roleId: input.roleId,
          ...(input.description ? { description: input.description } : {}),
        }),
      (error) =>
        isUniqueConstraintError(error)
          ? new ApiError(
              "CONFLICT",
              "That role already exists in this organization.",
              409
            )
          : toAccessApiError(error)
    );
    return { data: role };
  }),
};
