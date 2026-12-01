import { getCurrentSessionWithHeaders } from "@repo/auth/session";
import { expect, it, vi } from "vitest";
import { GET, POST } from "../../../api/settings/route";
import { setOwner } from "../../server/personal-config";
import { temporaryControlStore } from "../fixtures/control-store";

vi.mock("@repo/auth/session", () => ({
  getCurrentSessionWithHeaders: vi.fn(),
}));
function login(id: string) {
  vi.mocked(getCurrentSessionWithHeaders).mockResolvedValue({
    headers: new Headers(),
    session: {
      session: { expiresAt: new Date("2099-01-01") },
      user: { email: `${id}@example.test`, id, name: id },
    } as never,
  });
}
it("checks the authenticated owner and target revision when saving production settings", async () => {
  const fixture = temporaryControlStore();
  try {
    vi.stubEnv(
      "OMS_PRODUCTION_DATABASE_URL",
      "postgresql://user:pw@db.example.test/prod"
    );
    vi.stubEnv("OMS_PUBLIC_URL", "http://localhost:4000");
    const base = "http://localhost:4000/works/oms-management/api/settings";
    const read = () =>
      GET(new Request(`${base}?profileId=production&revision=1`));
    setOwner(fixture.store, "owner");
    login("stranger");
    expect((await read()).status).toBe(403);
    login("owner");
    const response = await read();
    expect(response.status).toBe(200);
    const settings = await response.json();
    expect(settings.writable).toBe(false);
    const post = (revision: number, origin = "http://localhost:4000") =>
      POST(
        new Request(base, {
          body: JSON.stringify({
            target: { profileId: "production", revision },
            update: { enabled: true, section: "writes" },
            version: settings.version,
          }),
          headers: {
            "content-type": "application/json",
            origin,
            "x-oms-action": "1",
          },
          method: "POST",
        })
      );
    expect((await post(1, "http://wrong.example.test")).status).toBe(403);
    expect((await post(2)).status).toBe(409);
    expect((await post(1)).status).toBe(200);
    expect(await (await read()).json()).toMatchObject({ writable: true });
    expect((await post(1)).status).toBe(409);
    login("stranger");
    expect((await post(1)).status).toBe(403);
  } finally {
    fixture.close();
  }
});
