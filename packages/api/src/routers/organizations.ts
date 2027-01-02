import { isKnownPermission } from "@repo/access-control";
import {
  createRole,
  listAuditLogs,
  listMembers,
  listRoles,
  PaginationCursorError,
  updateMemberRole,
} from "@repo/auth/access-control";
import {
  createInvitation,
  finishDelivery,
  listInvitations,
  revokeInvitation,
} from "@repo/auth/invitations";
import { keys } from "@repo/auth/keys";
import {
  createOrganizationForUser,
  isUniqueConstraintError,
  listOrganizationsForUser,
  normalizeOrganizationSlug,
} from "@repo/auth/organizations";
import { listPermissions } from "@repo/auth/permissions";
import { sendInvitationMail } from "@repo/mail";
import type { ApiContext } from "../context";
import { ApiError } from "../errors";
import { requireOrganizationInvitationsEnabled } from "../feature-guards";
import { API_RATE_LIMITS, requireRateLimit } from "../rate-limit";
import { requireOrganizationPermission, requireUser } from "./authz";
import { os } from "./implementer";
import {
  INVITATION_TTL_MS,
  memberRemoval,
  organizationDeletion,
  renewOrganizationInvitation,
  restoreOrganizationInvitation,
  roleEditing,
  toInvitationApiError,
  updateOrganizationHandler,
} from "./organization-management";
import { organizationOverview } from "./organization-overview";

const getDomainErrorCode = (error: unknown) => {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return error instanceof Error ? error.message : undefined;
};

const requireValidPage = async <T>(query: Promise<T>) => {
  try {
    return await query;
  } catch (error) {
    if (error instanceof PaginationCursorError) {
      throw new ApiError("VALIDATION_ERROR", error.message, 422);
    }
    throw error;
  }
};

const createOrganization = os.organizations.create.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    const slug = normalizeOrganizationSlug(input.slug ?? input.name);
    if (!slug) {
      throw new ApiError(
        "VALIDATION_ERROR",
        "Organization slug must contain letters or numbers.",
        422
      );
    }

    await requireRateLimit(
      `organizations.create:user:${user.id}`,
      API_RATE_LIMITS.organizationCreate
    );

    try {
      return {
        data: await createOrganizationForUser({
          name: input.name,
          slug,
          userId: user.id,
        }),
      };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ApiError(
          "CONFLICT",
          "That organization slug is already in use.",
          409
        );
      }
      throw error;
    }
  }
);

const listOrganizationInvitations = os.organizations.invitations.list.handler(
  async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "read"
    );
    const page = await requireValidPage(
      listInvitations({
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
        organizationId: input.organizationId,
      })
    );
    return { data: page.items, pageInfo: { nextCursor: page.nextCursor } };
  }
);

const createOrganizationInvitation =
  os.organizations.invitations.create.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "invite"
    );

    // Inviting someone to anything but the default Member role is a role
    // assignment, so it needs the same permission as changing a role.
    if (input.roleId) {
      await requireOrganizationPermission(
        user.id,
        input.organizationId,
        "members",
        "manage"
      );
    }

    await requireRateLimit(
      `invitations.create:user:${user.id}`,
      API_RATE_LIMITS.invitationCreate
    );

    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const { invitation, organizationName, token, replacement } =
      await createInvitation({
        deferDelivery: true,
        email: input.email,
        expiresAt,
        invitedById: user.id,
        organizationId: input.organizationId,
        ...(input.roleId ? { roleId: input.roleId } : {}),
      }).catch((error: unknown) => {
        throw toInvitationApiError(error);
      });
    const acceptUrl = new URL(
      `/invite/${token}`,
      keys().NEXT_PUBLIC_APP_URL
    ).toString();
    let delivery: "sent" | "failed" = "sent";
    try {
      await sendInvitationMail({
        inviterName: user.name,
        inviteUrl: acceptUrl,
        organizationName,
        to: invitation.email,
      });
    } catch (error) {
      delivery = "failed";
      context.logger.error("invitation.delivery_failed", {
        invitationId: invitation.id,
        message: error instanceof Error ? error.message : "Unknown mail error",
      });
    }

    if (replacement) {
      await finishDelivery(
        invitation.id,
        token,
        delivery === "sent",
        replacement
      ).catch((error: unknown) => {
        throw toInvitationApiError(error);
      });
    }
    return {
      data: {
        acceptUrl,
        delivery,
        email: invitation.email,
        expiresAt: replacement?.expiresAt ?? invitation.expiresAt,
        id: invitation.id,
        status: "PENDING" as const,
      },
    };
  });

const revokeOrganizationInvitation =
  os.organizations.invitations.revoke.handler(async ({ context, input }) => {
    requireOrganizationInvitationsEnabled();
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "invite"
    );
    try {
      await revokeInvitation({
        actorId: user.id,
        invitationId: input.invitationId,
        organizationId: input.organizationId,
      });
    } catch (error) {
      throw toInvitationApiError(error);
    }
  });

const createOrganizationRole = os.organizations.roles.create.handler(
  async ({ context, input }) => {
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

    try {
      const role = await createRole({
        actorId: user.id,
        name: input.name,
        organizationId: input.organizationId,
        permissions: input.permissions,
        ...(input.description ? { description: input.description } : {}),
      });
      return { data: role };
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ApiError(
          "CONFLICT",
          "That role already exists in this organization.",
          409
        );
      }
      throw error;
    }
  }
);

const listOrganizationRoles = os.organizations.roles.list.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "roles",
      "read"
    );
    const page = await requireValidPage(
      listRoles({
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
        organizationId: input.organizationId,
      })
    );
    return { data: page.items, pageInfo: { nextCursor: page.nextCursor } };
  }
);

const listOrganizationMembers = os.organizations.members.list.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "read"
    );
    const page = await requireValidPage(
      listMembers({
        ...(input.search ? { search: input.search } : {}),
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
        organizationId: input.organizationId,
      })
    );
    return {
      data: page.items.map((member) => ({
        ...member,
        status: "ACTIVE" as const,
      })),
      pageInfo: { nextCursor: page.nextCursor },
    };
  }
);

const updateOrganizationMemberRole =
  os.organizations.members.updateRole.handler(async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "members",
      "manage"
    );
    try {
      await updateMemberRole({
        actorId: user.id,
        membershipId: input.membershipId,
        organizationId: input.organizationId,
        roleId: input.roleId,
      });
    } catch (error) {
      const errorCode = getDomainErrorCode(error);
      if (
        ["ROLE_NOT_FOUND", "MEMBERSHIP_NOT_FOUND"].includes(errorCode ?? "")
      ) {
        throw new ApiError(
          "NOT_FOUND",
          "Role or membership not found in this organization.",
          404
        );
      }
      if (errorCode === "LAST_OWNER_REQUIRED") {
        throw new ApiError(
          "CONFLICT",
          "An organization must keep at least one active Owner.",
          409
        );
      }
      if (errorCode === "OWNER_ROLE_REQUIRES_OWNER") {
        throw new ApiError(
          "FORBIDDEN",
          "Only an Owner or super admin can assign or remove the Owner role.",
          403
        );
      }
      if (errorCode === "OWNER_UPDATE_CONFLICT") {
        throw new ApiError(
          "CONFLICT",
          "The Owner role changed concurrently. Please retry.",
          409
        );
      }
      throw error;
    }
  });

const listOrganizationAuditLogs = os.organizations.auditLogs.handler(
  async ({ context, input }) => {
    const user = await requireUser(context.headers);
    await requireOrganizationPermission(
      user.id,
      input.organizationId,
      "audit",
      "read"
    );
    const page = await requireValidPage(
      listAuditLogs({
        ...(input.actionPrefix ? { actionPrefix: input.actionPrefix } : {}),
        ...(input.cursor ? { cursor: input.cursor } : {}),
        limit: input.limit,
        organizationId: input.organizationId,
        ...(input.query ? { query: input.query } : {}),
      })
    );
    return { data: page.items, pageInfo: { nextCursor: page.nextCursor } };
  }
);

export const organizationsRouter = {
  auditLogs: listOrganizationAuditLogs,
  create: createOrganization,
  deletion: organizationDeletion,
  invitations: {
    create: createOrganizationInvitation,
    list: listOrganizationInvitations,
    renew: renewOrganizationInvitation,
    restore: restoreOrganizationInvitation,
    revoke: revokeOrganizationInvitation,
  },
  list: os.organizations.list.handler(async ({ context }) => {
    const user = await requireUser(context.headers);
    const organizations = await listOrganizationsForUser(user.id);
    return {
      data: organizations.map(({ _count, memberships, ...organization }) => ({
        ...organization,
        memberCount: _count.memberships,
        role: memberships[0]?.role?.name ?? null,
        storeCount: _count.shopifyStores,
      })),
    };
  }),
  members: {
    list: listOrganizationMembers,
    ...memberRemoval,
    updateRole: updateOrganizationMemberRole,
  },
  overview: organizationOverview,
  permissions: os.organizations.permissions.handler(
    async ({ context, input }) => {
      const user = await requireUser(context.headers);
      return {
        data: {
          permissions: await listPermissions({
            organizationId: input.organizationId,
            userId: user.id,
          }),
        },
      };
    }
  ),
  roles: {
    create: createOrganizationRole,
    list: listOrganizationRoles,
    ...roleEditing,
  },
  update: updateOrganizationHandler,
};

export const createApiContext = (
  headers: Headers,
  context: Pick<ApiContext, "logger" | "requestId">
): ApiContext => ({ headers, ...context });
