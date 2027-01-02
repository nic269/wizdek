import { randomUUID } from "node:crypto";
import { prisma, syncSystemRoles } from "@repo/database";
import { afterEach, describe, expect, it } from "vitest";
import {
  createRole,
  deleteRole,
  listAuditLogs,
  listMembers,
  listRoles,
  removeMember,
  restoreMember,
  updateRole,
} from "../src/access-control";
import {
  acceptInvitation,
  createInvitation,
  declineInvitation,
  finishDelivery,
  hashInvitationToken,
  listInvitations,
  listInvitationsForEmail,
  renewInvitation,
  restoreInvitation,
  revokeInvitation,
} from "../src/invitations";
import {
  cancelOrganizationDeletion,
  deleteDueOrganizations,
  listOrganizationsForUser,
  ORGANIZATION_DELETION_DELAY_MS,
  scheduleOrganizationDeletion,
  updateOrganization,
} from "../src/organizations";
import { findPasswordResetEmail } from "../src/password-reset";

const sessionFor = async (userId: string) =>
  (
    await prisma.session.create({
      data: { userId, token: randomUUID(), expiresAt: new Date("2035-01-01") },
    })
  ).id;

const organizationIds: string[] = [];
const userIds: string[] = [];

const createUser = async (label: string) => {
  const user = await prisma.user.create({
    data: {
      email: `${label}-${randomUUID()}@example.com`,
      emailVerified: true,
      name: label,
      status: "ACTIVE",
    },
  });
  userIds.push(user.id);
  return user;
};

/** An organization with an Owner and a Member. */
const createOrganization = async () => {
  const suffix = randomUUID();
  const organization = await prisma.organization.create({
    data: { name: `Org ${suffix}`, slug: `org-${suffix}` },
  });
  organizationIds.push(organization.id);
  const roles = await prisma.$transaction((transaction) =>
    syncSystemRoles(transaction, organization.id)
  );
  const owner = await createUser("owner");
  const member = await createUser("member");
  const ownerMembership = await prisma.membership.create({
    data: {
      organizationId: organization.id,
      roleId: roles.Owner.id,
      status: "ACTIVE",
      userId: owner.id,
    },
  });
  const memberMembership = await prisma.membership.create({
    data: {
      organizationId: organization.id,
      roleId: roles.Member.id,
      status: "ACTIVE",
      userId: member.id,
    },
  });
  return {
    member,
    memberMembership,
    organization,
    owner,
    ownerMembership,
    roles,
  };
};

const auditActions = async (organizationId: string) =>
  (
    await prisma.auditLog.findMany({
      orderBy: { createdAt: "asc" },
      select: { action: true },
      where: { organizationId },
    })
  ).map(({ action }) => action);

afterEach(async () => {
  await prisma.organization.deleteMany({
    where: { id: { in: organizationIds.splice(0) } },
  });
  await prisma.user.deleteMany({ where: { id: { in: userIds.splice(0) } } });
});

describe("roles", () => {
  it("edits a custom role, refuses system roles, and deletes it once unused", async () => {
    const { memberMembership, organization, owner, roles } =
      await createOrganization();
    const role = await createRole({
      actorId: owner.id,
      name: "Support",
      organizationId: organization.id,
      permissions: [{ action: "read", module: "members" }],
    });
    expect(role.isSystem).toBe(false);

    const updated = await updateRole({
      actorId: owner.id,
      description: "Answers customers",
      name: "Support team",
      organizationId: organization.id,
      permissions: [
        { action: "read", module: "members" },
        { action: "read", module: "roles" },
      ],
      roleId: role.id,
    });
    expect(updated).toMatchObject({
      description: "Answers customers",
      name: "Support team",
      permissions: [
        { action: "read", module: "members" },
        { action: "read", module: "roles" },
      ],
    });

    await expect(
      updateRole({
        actorId: owner.id,
        name: "Boss",
        organizationId: organization.id,
        permissions: [{ action: "read", module: "members" }],
        roleId: roles.Admin.id,
      })
    ).rejects.toMatchObject({ code: "SYSTEM_ROLE_LOCKED" });

    await prisma.membership.update({
      data: { roleId: role.id },
      where: { id: memberMembership.id },
    });
    await expect(
      deleteRole({
        actorId: owner.id,
        organizationId: organization.id,
        roleId: role.id,
      })
    ).rejects.toMatchObject({ code: "ROLE_IN_USE" });

    const listed = await listRoles({
      limit: 20,
      organizationId: organization.id,
    });
    expect(
      listed.items.find(({ id }) => id === role.id)?._count.memberships
    ).toBe(1);

    await prisma.membership.update({
      data: { roleId: roles.Member.id },
      where: { id: memberMembership.id },
    });
    await deleteRole({
      actorId: owner.id,
      organizationId: organization.id,
      roleId: role.id,
    });
    await expect(
      prisma.role.findUnique({ where: { id: role.id } })
    ).resolves.toBeNull();
    expect(await auditActions(organization.id)).toEqual([
      "role.created",
      "role.updated",
      "role.deleted",
    ]);
  });
});

describe("members", () => {
  it("removes and restores a member, but never an Owner or oneself", async () => {
    const { member, memberMembership, organization, owner, ownerMembership } =
      await createOrganization();
    await prisma.session.create({
      data: {
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
        token: randomUUID(),
        updatedAt: new Date("2026-12-01T10:00:00.000Z"),
        userId: member.id,
      },
    });

    const before = await listMembers({
      limit: 20,
      organizationId: organization.id,
    });
    expect(
      before.items.find(({ id }) => id === memberMembership.id)?.lastActiveAt
    ).toEqual(new Date("2026-12-01T10:00:00.000Z"));
    expect(
      before.items.find(({ id }) => id === ownerMembership.id)?.lastActiveAt
    ).toBeNull();

    await expect(
      removeMember({
        actorId: owner.id,
        membershipId: ownerMembership.id,
        organizationId: organization.id,
      })
    ).rejects.toMatchObject({ code: "SELF_REMOVAL" });
    await expect(
      removeMember({
        actorId: member.id,
        membershipId: ownerMembership.id,
        organizationId: organization.id,
      })
    ).rejects.toMatchObject({ code: "OWNER_CANNOT_BE_REMOVED" });

    await removeMember({
      actorId: owner.id,
      membershipId: memberMembership.id,
      organizationId: organization.id,
    });
    const after = await listMembers({
      limit: 20,
      organizationId: organization.id,
    });
    expect(after.items.map(({ id }) => id)).toEqual([ownerMembership.id]);

    await restoreMember({
      actorId: owner.id,
      membershipId: memberMembership.id,
      organizationId: organization.id,
    });
    await expect(
      prisma.membership.findUnique({
        select: { status: true },
        where: { id: memberMembership.id },
      })
    ).resolves.toEqual({ status: "ACTIVE" });
    expect(await auditActions(organization.id)).toEqual([
      "member.removed",
      "member.restored",
    ]);
  });

  it("finds audit events by member or target", async () => {
    const { member, memberMembership, organization, owner } =
      await createOrganization();
    await removeMember({
      actorId: owner.id,
      membershipId: memberMembership.id,
      organizationId: organization.id,
    });
    await prisma.auditLog.create({
      data: {
        action: "flow.created",
        actorId: member.id,
        organizationId: organization.id,
        targetId: "flow-1",
        targetType: "Flow",
      },
    });
    await prisma.auditLog.create({
      data: {
        action: "invitation.created",
        actorId: owner.id,
        metadata: { email: "named-target@example.com" },
        organizationId: organization.id,
        targetId: "invitation-1",
        targetType: "Invitation",
      },
    });

    const byOwner = await listAuditLogs({
      limit: 20,
      organizationId: organization.id,
      query: owner.email.toUpperCase(),
    });
    expect(byOwner.items.map(({ action }) => action)).toEqual([
      "invitation.created",
      "member.removed",
    ]);
    const byNamedTarget = await listAuditLogs({
      limit: 20,
      organizationId: organization.id,
      query: "NAMED-TARGET",
    });
    expect(byNamedTarget.items.map(({ action }) => action)).toEqual([
      "invitation.created",
    ]);
    const byTarget = await listAuditLogs({
      limit: 20,
      organizationId: organization.id,
      query: "flow",
    });
    expect(byTarget.items.map(({ action }) => action)).toEqual([
      "flow.created",
    ]);
  });
});

describe("invitations", () => {
  it("declines once, tells who invited, and records it", async () => {
    const { organization, owner } = await createOrganization();
    const { invitation, token } = await createInvitation({
      email: "declines@example.com",
      expiresAt: new Date(Date.now() + 60_000),
      invitedById: owner.id,
      organizationId: organization.id,
    });
    await expect(declineInvitation({ token })).resolves.toEqual({
      email: "declines@example.com",
      inviter: { email: owner.email, name: owner.name },
      organizationName: organization.name,
    });
    await expect(
      prisma.invitation.findUnique({
        select: { status: true },
        where: { id: invitation.id },
      })
    ).resolves.toEqual({ status: "DECLINED" });
    await expect(declineInvitation({ token })).rejects.toMatchObject({
      code: "INVITATION_NOT_PENDING",
    });
    const audit = await listAuditLogs({
      actionPrefix: "invitation.declined",
      limit: 5,
      organizationId: organization.id,
    });
    expect(audit.items).toHaveLength(1);
  });

  it("lists open invitations for an email and joins one by id", async () => {
    const { organization, owner, roles } = await createOrganization();
    const invitee = await createUser("invitee");
    const { invitation } = await createInvitation({
      email: invitee.email.toUpperCase(),
      expiresAt: new Date(Date.now() + 60_000),
      invitedById: owner.id,
      organizationId: organization.id,
      roleId: roles.Viewer.id,
    });
    const open = await listInvitationsForEmail({ email: invitee.email });
    expect(open).toEqual([
      expect.objectContaining({
        id: invitation.id,
        invitedBy: { name: owner.name },
        organization: { id: organization.id, name: organization.name },
        role: { name: "Viewer" },
      }),
    ]);

    const stranger = await createUser("stranger");
    await expect(
      acceptInvitation({
        invitationId: invitation.id,
        userEmail: stranger.email,
        sessionId: await sessionFor(stranger.id),
        userId: stranger.id,
      })
    ).rejects.toMatchObject({ code: "INVITATION_EMAIL_MISMATCH" });
    await expect(
      acceptInvitation({
        invitationId: invitation.id,
        userEmail: invitee.email,
        sessionId: await sessionFor(invitee.id),
        userId: invitee.id,
      })
    ).resolves.toMatchObject({ id: organization.id });
    await expect(
      listInvitationsForEmail({ email: invitee.email })
    ).resolves.toEqual([]);
  });

  it("finds the account behind a live password reset link", async () => {
    const user = await createUser("resets");
    const token = randomUUID();
    await prisma.verification.create({
      data: {
        expiresAt: new Date(Date.now() + 60_000),
        identifier: `reset-password:${token}`,
        value: user.id,
      },
    });
    await expect(findPasswordResetEmail(token)).resolves.toBe(user.email);
    await expect(
      findPasswordResetEmail(token, new Date(Date.now() + 120_000))
    ).resolves.toBeNull();
    await expect(findPasswordResetEmail(randomUUID())).resolves.toBeNull();
    await prisma.verification.deleteMany({
      where: { identifier: `reset-password:${token}` },
    });
  });

  it("invites with a role, renews the link, and restores a revoke", async () => {
    const { organization, owner, roles } = await createOrganization();
    const { invitation, token } = await createInvitation({
      email: "New@Example.com",
      expiresAt: new Date(Date.now() + 60_000),
      invitedById: owner.id,
      organizationId: organization.id,
      roleId: roles.Viewer.id,
    });
    await expect(
      createInvitation({
        email: "boss@example.com",
        expiresAt: new Date(Date.now() + 60_000),
        invitedById: owner.id,
        organizationId: organization.id,
        roleId: roles.Owner.id,
      })
    ).rejects.toMatchObject({ code: "INVITATION_ROLE_INVALID" });

    const listed = await listInvitations({
      limit: 20,
      organizationId: organization.id,
    });
    expect(listed.items[0]?.role).toEqual({
      id: roles.Viewer.id,
      name: "Viewer",
    });

    // An expired invitation gets a new link; the old one stops working.
    await prisma.invitation.update({
      data: { expiresAt: new Date(Date.now() - 1000), status: "EXPIRED" },
      where: { id: invitation.id },
    });
    const later = new Date(Date.now() + ORGANIZATION_DELETION_DELAY_MS);
    const renewed = await renewInvitation({
      actorId: owner.id,
      expiresAt: later,
      invitationId: invitation.id,
      organizationId: organization.id,
    });
    expect(renewed).toMatchObject({ email: "new@example.com" });
    expect(renewed.token).not.toBe(token);
    await expect(
      prisma.invitation.findUnique({
        select: { expiresAt: true, status: true, tokenHash: true },
        where: { id: invitation.id },
      })
    ).resolves.toEqual({
      expiresAt: later,
      status: "PENDING",
      tokenHash: hashInvitationToken(renewed.token),
    });

    await revokeInvitation({
      actorId: owner.id,
      invitationId: invitation.id,
      organizationId: organization.id,
    });
    await restoreInvitation({
      actorId: owner.id,
      invitationId: invitation.id,
      organizationId: organization.id,
    });
    await expect(
      prisma.invitation.findUnique({
        select: { revokedAt: true, status: true },
        where: { id: invitation.id },
      })
    ).resolves.toEqual({ revokedAt: null, status: "PENDING" });

    // A revoked invitation that has since expired stays revoked.
    await revokeInvitation({
      actorId: owner.id,
      invitationId: invitation.id,
      organizationId: organization.id,
    });
    await expect(
      restoreInvitation({
        actorId: owner.id,
        invitationId: invitation.id,
        now: new Date(later.getTime() + 1000),
        organizationId: organization.id,
      })
    ).rejects.toMatchObject({ code: "INVITATION_NOT_PENDING" });
    expect(await auditActions(organization.id)).toEqual([
      "invitation.created",
      "invitation.renewed",
      "invitation.revoked",
      "invitation.restored",
      "invitation.revoked",
    ]);
  });
});

describe("organization", () => {
  it("renames, schedules and cancels deletion", async () => {
    const { organization, owner } = await createOrganization();
    await updateOrganization({
      actorId: owner.id,
      name: "  Renamed  ",
      organizationId: organization.id,
    });

    await expect(
      scheduleOrganizationDeletion({
        actorId: owner.id,
        confirmSlug: "wrong",
        organizationId: organization.id,
      })
    ).rejects.toMatchObject({ code: "SLUG_MISMATCH" });
    const now = new Date("2026-12-07T00:00:00.000Z");
    const scheduled = await scheduleOrganizationDeletion({
      actorId: owner.id,
      confirmSlug: organization.slug,
      now,
      organizationId: organization.id,
    });
    expect(scheduled.deletionScheduledFor).toEqual(
      new Date("2026-12-14T00:00:00.000Z")
    );
    // Asking again keeps the first date.
    await expect(
      scheduleOrganizationDeletion({
        actorId: owner.id,
        confirmSlug: organization.slug,
        organizationId: organization.id,
      })
    ).resolves.toEqual(scheduled);

    const [listed] = await listOrganizationsForUser(owner.id);
    expect(listed).toMatchObject({
      deletionScheduledFor: scheduled.deletionScheduledFor,
      name: "Renamed",
    });

    await cancelOrganizationDeletion({
      actorId: owner.id,
      organizationId: organization.id,
    });
    await expect(
      cancelOrganizationDeletion({
        actorId: owner.id,
        organizationId: organization.id,
      })
    ).rejects.toMatchObject({ code: "DELETION_NOT_SCHEDULED" });
    expect(await auditActions(organization.id)).toEqual([
      "organization.renamed",
      "organization.deletion_scheduled",
      "organization.deletion_cancelled",
    ]);
  });

  it("deletes due organizations with their stored files", async () => {
    const due = await createOrganization();
    const notDue = await createOrganization();
    const now = new Date();
    await prisma.organization.update({
      data: { deletionScheduledFor: new Date(now.getTime() - 1000) },
      where: { id: due.organization.id },
    });
    await prisma.organization.update({
      data: { deletionScheduledFor: new Date(now.getTime() + 60_000) },
      where: { id: notDue.organization.id },
    });
    // Stores using an app are deleted together with the app.
    const app = await prisma.shopifyApp.create({
      data: {
        clientId: "client",
        clientSecretEncrypted: "secret",
        name: "App",
        organizationId: due.organization.id,
      },
    });
    await prisma.shopifyStore.create({
      data: {
        apiVersion: "2026-10",
        appId: app.id,
        name: "Store",
        organizationId: due.organization.id,
        shopDomain: `${randomUUID()}.myshopify.com`,
        strategy: "OAUTH",
      },
    });
    await prisma.fileAsset.create({
      data: {
        contentType: "text/csv",
        fileName: "export.csv",
        objectKey: `organizations/${due.organization.id}/flow-exports/a.csv`,
        organizationId: due.organization.id,
        provider: "local",
        sizeBytes: 10,
      },
    });
    await prisma.databaseBackup.create({
      data: {
        connectionName: "Main",
        databaseName: "main",
        engine: "POSTGRESQL",
        objectKey: `organizations/${due.organization.id}/backups/b.dump`,
        organizationId: due.organization.id,
      },
    });

    const deletedKeys: string[] = [];
    const deletedFolders: string[] = [];
    const result = await deleteDueOrganizations({
      deleteObject: (key) => {
        deletedKeys.push(key);
        return Promise.resolve();
      },
      deleteOrganizationFolder: (organizationId) => {
        deletedFolders.push(organizationId);
        return Promise.resolve();
      },
      now,
    });

    expect(result).toEqual({ deleted: [due.organization.id], failed: [] });
    // Files not on record, such as flow checkpoints, go with the folder.
    expect(deletedFolders).toEqual([due.organization.id]);
    expect(deletedKeys.sort()).toEqual([
      `organizations/${due.organization.id}/backups/b.dump`,
      `organizations/${due.organization.id}/flow-exports/a.csv`,
    ]);
    await expect(
      prisma.organization.findUnique({ where: { id: due.organization.id } })
    ).resolves.toBeNull();
    await expect(
      prisma.fileAsset.count({ where: { organizationId: due.organization.id } })
    ).resolves.toBe(0);
    await expect(
      prisma.organization.findUnique({ where: { id: notDue.organization.id } })
    ).resolves.not.toBeNull();
  });

  it("keeps an organization whose files couldn't be deleted", async () => {
    const { organization } = await createOrganization();
    const now = new Date();
    await prisma.organization.update({
      data: { deletionScheduledFor: new Date(now.getTime() - 1000) },
      where: { id: organization.id },
    });
    await prisma.fileAsset.create({
      data: {
        contentType: "text/csv",
        fileName: "export.csv",
        objectKey: `organizations/${organization.id}/flow-exports/a.csv`,
        organizationId: organization.id,
        provider: "local",
        sizeBytes: 10,
      },
    });

    const result = await deleteDueOrganizations({
      deleteObject: () => Promise.reject(new Error("storage down")),
      deleteOrganizationFolder: () => Promise.resolve(),
      now,
    });

    expect(result.failed).toContain(organization.id);
    await expect(
      prisma.organization.findUnique({ where: { id: organization.id } })
    ).resolves.not.toBeNull();
  });

  it("keeps an organization whose folder couldn't be deleted", async () => {
    const { organization } = await createOrganization();
    const now = new Date();
    await prisma.organization.update({
      data: { deletionScheduledFor: new Date(now.getTime() - 1000) },
      where: { id: organization.id },
    });

    const result = await deleteDueOrganizations({
      deleteObject: () => Promise.resolve(),
      deleteOrganizationFolder: (organizationId) =>
        organizationId === organization.id
          ? Promise.reject(new Error("storage down"))
          : Promise.resolve(),
      now,
    });

    expect(result.failed).toContain(organization.id);
    await expect(
      prisma.organization.findUnique({ where: { id: organization.id } })
    ).resolves.not.toBeNull();
  });
});

describe("workspace access integrity", () => {
  it("enforces organization ownership on invitation and membership role references", async () => {
    const a = await createOrganization();
    const b = await createOrganization();
    await expect(
      prisma.membership.update({
        where: { id: a.memberMembership.id },
        data: { roleId: b.roles.Member.id },
      })
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      prisma.invitation.create({
        data: {
          email: a.owner.email,
          organizationId: a.organization.id,
          roleId: b.roles.Viewer.id,
          expiresAt: new Date(Date.now() + 60_000),
          tokenHash: randomUUID(),
        },
      })
    ).rejects.toMatchObject({ code: "P2003" });
  });
  it("serializes role edits and prevents stale deletes and orphaned invitations", async () => {
    const { owner, organization } = await createOrganization();
    const scope = { actorId: owner.id, organizationId: organization.id };
    const permissions = [{ action: "read", module: "members" }] as const;
    const role = await createRole({
      ...scope,
      name: "Support",
      permissions: [...permissions],
    });
    const edit = {
      ...scope,
      roleId: role.id,
      expectedUpdatedAt: role.updatedAt.toISOString(),
    };
    const edits = await Promise.allSettled(
      ["Support A", "Support B"].map((name) =>
        updateRole({ ...edit, name, permissions: [...permissions] })
      )
    );
    expect(edits.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(edits.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "ROLE_CHANGED" },
    });
    await expect(deleteRole(edit)).rejects.toMatchObject({
      code: "ROLE_CHANGED",
    });
    const { invitation } = await createInvitation({
      organizationId: organization.id,
      invitedById: owner.id,
      email: "pending@example.com",
      roleId: role.id,
      expiresAt: new Date(Date.now() + 60_000),
    });
    await expect(
      deleteRole({ ...scope, roleId: role.id })
    ).rejects.toMatchObject({ code: "ROLE_IN_USE" });
    await revokeInvitation({ ...scope, invitationId: invitation.id });
    await deleteRole({ ...scope, roleId: role.id });
    await expect(
      restoreInvitation({ ...scope, invitationId: invitation.id })
    ).rejects.toMatchObject({ code: "INVITATION_NOT_PENDING" });
  });
  it("preserves a delivered link on failure and rejects an obsolete delivery or revoked session", async () => {
    const { owner, organization } = await createOrganization();
    const user = await createUser("recipient");
    const expiresAt = new Date(Date.now() + 60_000);
    const { invitation, token } = await createInvitation({
      organizationId: organization.id,
      invitedById: owner.id,
      email: user.email,
      expiresAt,
    });
    const scope = {
      actorId: owner.id,
      organizationId: organization.id,
      invitationId: invitation.id,
      expiresAt,
      deferDelivery: true,
    };
    const failed = await renewInvitation(scope);
    await expect(
      finishDelivery(invitation.id, failed.token, false, { expiresAt })
    ).rejects.toMatchObject({ code: "INVITATION_DELIVERY_FAILED" });
    expect(
      (
        await prisma.invitation.findUniqueOrThrow({
          where: { id: invitation.id },
        })
      ).tokenHash
    ).toBe(hashInvitationToken(token));
    const first = await renewInvitation(scope);
    const last = await renewInvitation(scope);
    await expect(
      finishDelivery(invitation.id, first.token, true, { expiresAt })
    ).rejects.toMatchObject({ code: "INVITATION_NOT_PENDING" });
    await finishDelivery(invitation.id, last.token, true, { expiresAt });
    const account = {
      userEmail: user.email,
      userId: user.id,
      sessionId: await sessionFor(user.id),
    };
    await expect(acceptInvitation({ ...account, token })).rejects.toMatchObject(
      { code: "INVITATION_NOT_FOUND" }
    );
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: false },
    });
    await expect(
      acceptInvitation({ ...account, invitationId: invitation.id })
    ).rejects.toMatchObject({ code: "INVITATION_SESSION_INVALID" });
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true },
    });
    await prisma.session.delete({ where: { id: account.sessionId } });
    await expect(
      acceptInvitation({ ...account, token: last.token })
    ).rejects.toMatchObject({ code: "INVITATION_SESSION_INVALID" });
    await expect(
      acceptInvitation({
        ...account,
        sessionId: await sessionFor(user.id),
        token: last.token,
      })
    ).resolves.toMatchObject({ id: organization.id });
  });
  it("cannot reactivate an expired invite after a newer invite supersedes it", async () => {
    const { organization, owner } = await createOrganization();
    const scope = {
      organizationId: organization.id,
      email: "replace@example.test",
      invitedById: owner.id,
      expiresAt: new Date(Date.now() + 60_000),
    };
    const old = await createInvitation(scope);
    await prisma.invitation.update({
      where: { id: old.invitation.id },
      data: {
        status: "EXPIRED",
        expiresAt: new Date(0),
        createdAt: new Date(0),
      },
    });
    const request = {
      actorId: owner.id,
      organizationId: organization.id,
      invitationId: old.invitation.id,
      expiresAt: scope.expiresAt,
      deferDelivery: true,
    };
    const send = await renewInvitation(request);
    await createInvitation(scope);
    await expect(
      finishDelivery(old.invitation.id, send.token, true, {
        expiresAt: scope.expiresAt,
      })
    ).rejects.toMatchObject({ code: "INVITATION_NOT_PENDING" });
    await expect(renewInvitation(request)).rejects.toMatchObject({
      code: "INVITATION_NOT_PENDING",
    });
  });
  it("invalidates reset links upon an email change", async () => {
    const user = await createUser("reset");
    const token = randomUUID();
    await prisma.verification.create({
      data: {
        identifier: `reset-password:${token}`,
        value: user.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    expect(await findPasswordResetEmail(token)).toBe(user.email);
    await prisma.user.update({
      where: { id: user.id },
      data: { email: `new-${user.email}` },
    });
    expect(await findPasswordResetEmail(token)).toBeNull();
  });
  it("searches the complete member list without loading every page", async () => {
    const { organization, member } = await createOrganization();
    const page = { organizationId: organization.id, limit: 1 };
    const first = await listMembers(page);
    expect(first.nextCursor).toBeTruthy();
    const second = await listMembers({
      ...page,
      cursor: first.nextCursor ?? "",
    });
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect(
      (await listMembers({ ...page, search: member.email.toUpperCase() }))
        .items[0]?.user.id
    ).toBe(member.id);
    expect((await listMembers({ ...page, search: "%" })).items).toHaveLength(0);
  });
});
