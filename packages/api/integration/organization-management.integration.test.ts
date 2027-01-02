import { randomUUID } from "node:crypto";
import { prisma } from "@repo/database";
import { getStorageProvider, organizationObjectPrefix } from "@repo/storage";
import { afterAll, describe, expect, it, vi } from "vitest";
import { runOrganizationMaintenance } from "../src/jobs";
import { createApiHarness } from "./support";

vi.mock("@repo/auth/session", () => ({ getCurrentSession: vi.fn() }));

const { call, cleanup, createActor, createActorWithPermissions } =
  createApiHarness();

afterAll(cleanup);

const DAY = 24 * 60 * 60 * 1000;

describe("organization settings", () => {
  it("lets only an Owner schedule and cancel deletion", async () => {
    const owner = await createActor("Owner");
    const organization = await prisma.organization.findUniqueOrThrow({
      where: { id: owner.organizationId },
    });
    const admin = await createActorWithPermissions(owner.organizationId, [
      { action: "update", module: "organization" },
    ]);
    const path = `/api/organizations/${owner.organizationId}/deletion`;

    const forbidden = await call(admin, "POST", path, {
      confirmSlug: organization.slug,
    });
    expect(forbidden.status).toBe(403);

    const mismatch = await call(owner, "POST", path, { confirmSlug: "nope" });
    expect(mismatch.status).toBe(422);

    const scheduled = await call(owner, "POST", path, {
      confirmSlug: organization.slug,
    });
    expect(scheduled.status).toBe(200);
    const when = new Date(scheduled.json.data.deletionScheduledFor).getTime();
    expect(when - Date.now()).toBeGreaterThan(7 * DAY - 60_000);

    const listed = await call(owner, "GET", "/api/organizations");
    expect(
      listed.json.data.find(
        ({ id }: { id: string }) => id === owner.organizationId
      )?.deletionScheduledFor
    ).toBe(scheduled.json.data.deletionScheduledFor);

    expect((await call(owner, "DELETE", path)).status).toBe(204);
    expect((await call(owner, "DELETE", path)).status).toBe(409);

    // Renaming needs organization:update, which the custom role holds.
    const renamed = await call(
      admin,
      "PATCH",
      `/api/organizations/${owner.organizationId}`,
      { name: "Renamed Co" }
    );
    expect(renamed.status).toBe(200);
    expect(renamed.json.data.name).toBe("Renamed Co");
  });
});

describe("members and invitations", () => {
  it("needs members:manage to invite with a role other than Member", async () => {
    const owner = await createActor("Owner");
    const inviter = await createActorWithPermissions(owner.organizationId, [
      { action: "invite", module: "members" },
    ]);
    const viewer = await prisma.role.findFirstOrThrow({
      where: { name: "Viewer", organizationId: owner.organizationId },
    });
    const path = `/api/organizations/${owner.organizationId}/invitations`;

    const denied = await call(inviter, "POST", path, {
      email: `a-${randomUUID()}@example.com`,
      roleId: viewer.id,
    });
    expect(denied.status).toBe(403);

    const invited = await call(owner, "POST", path, {
      email: `b-${randomUUID()}@example.com`,
      roleId: viewer.id,
    });
    expect(invited.status).toBe(201);

    const renewed = await call(
      owner,
      "POST",
      `${path}/${invited.json.data.id}/renew`,
      {}
    );
    expect(renewed.status).toBe(200);
    expect(renewed.json.data.delivery).toBe("not_sent");
    expect(renewed.json.data.acceptUrl).not.toBe(invited.json.data.acceptUrl);

    const listed = await call(owner, "GET", path);
    expect(listed.json.data[0].role).toEqual({ id: viewer.id, name: "Viewer" });
  });

  it("removes a member, who then loses access, and restores them", async () => {
    const owner = await createActor("Owner");
    const organization = await prisma.organization.findUniqueOrThrow({
      select: { id: true, name: true, slug: true },
      where: { id: owner.organizationId },
    });
    const member = await createActor("Member", {
      organizationId: organization.id,
      roles: Object.fromEntries(
        (
          await prisma.role.findMany({
            where: { organizationId: organization.id },
          })
        ).map((role) => [role.name, role])
      ) as never,
    });
    const membership = await prisma.membership.findFirstOrThrow({
      where: { organizationId: organization.id, userId: member.userId },
    });
    const membersPath = `/api/organizations/${organization.id}/members`;

    const record = await prisma.user.findUniqueOrThrow({
      where: { id: member.userId },
    });
    const filtered = await call(
      owner,
      "GET",
      `${membersPath}?limit=1&search=${encodeURIComponent(record.email.toUpperCase())}`
    );
    expect(filtered.status).toBe(200);
    expect(filtered.json.data).toMatchObject([{ id: membership.id }]);
    expect(filtered.json.pageInfo.nextCursor).toBeNull();
    expect((await call(member, "GET", membersPath)).status).toBe(200);
    expect(
      (await call(owner, "DELETE", `${membersPath}/${membership.id}`)).status
    ).toBe(204);
    expect((await call(member, "GET", membersPath)).status).toBe(403);

    const restored = await call(
      owner,
      "POST",
      `${membersPath}/${membership.id}/restore`
    );
    expect(restored.status).toBe(204);
    expect((await call(member, "GET", membersPath)).status).toBe(200);
  });
});

describe("organization maintenance", () => {
  it("deletes due organizations and audit events past retention", async () => {
    const due = await createActor("Owner");
    const kept = await createActor("Owner");
    await prisma.organization.update({
      data: { deletionScheduledFor: new Date(Date.now() - 1000) },
      where: { id: due.organizationId },
    });
    const old = await prisma.auditLog.create({
      data: {
        action: "flow.created",
        createdAt: new Date(Date.now() - 401 * DAY),
        organizationId: kept.organizationId,
      },
    });
    const recent = await prisma.auditLog.create({
      data: {
        action: "flow.created",
        createdAt: new Date(Date.now() - 399 * DAY),
        organizationId: kept.organizationId,
      },
    });

    // Checkpoints have no database record; the organization's folder goes.
    const storage = getStorageProvider();
    const checkpoint = `${organizationObjectPrefix(due.organizationId)}flow-checkpoints/c.json`;
    const keptFile = `${organizationObjectPrefix(kept.organizationId)}flow-checkpoints/c.json`;
    for (const key of [checkpoint, keptFile]) {
      await storage.putObject({
        body: new TextEncoder().encode("{}"),
        contentType: "application/json",
        key,
      });
    }

    const result = await runOrganizationMaintenance();

    expect(result.organizations.deleted).toContain(due.organizationId);
    await expect(storage.getObject({ key: checkpoint })).rejects.toThrow();
    await expect(storage.getObject({ key: keptFile })).resolves.toMatchObject({
      key: keptFile,
    });
    await storage.deletePrefix({
      prefix: organizationObjectPrefix(kept.organizationId),
    });
    await expect(
      prisma.organization.findUnique({ where: { id: due.organizationId } })
    ).resolves.toBeNull();
    await expect(
      prisma.auditLog.findUnique({ where: { id: old.id } })
    ).resolves.toBeNull();
    await expect(
      prisma.auditLog.findUnique({ where: { id: recent.id } })
    ).resolves.not.toBeNull();
  });
});
