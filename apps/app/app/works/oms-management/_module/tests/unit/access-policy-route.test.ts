import { expect, it, vi } from "vitest";
import { GET, POST } from "../../../api/access-policy/route";

const mocks = vi.hoisted(() => ({
  audit: vi.fn(),
  bridge: vi.fn(),
  resolve: vi.fn(),
  verify: vi.fn(),
  writes: vi.fn(),
}));
vi.mock("../../server/http/guard", () => ({
  guard: (_request: Request, handler: (context: unknown) => unknown) =>
    handler({ actor: { id: "operator" }, config: {} }),
  readBody: (req: Request) => req.json(),
}));
vi.mock("../../server/target/context", () => ({
  profiles: () => ({ resolve: mocks.resolve, store: { audit: mocks.audit } }),
  readTarget: (
    _actor: unknown,
    _ref: unknown,
    _config: unknown,
    _feature: string,
    fn: (...args: unknown[]) => unknown
  ) => fn({}, { globalDiagnostics: true }, { databaseIdentity: "fixture-db" }),
}));
vi.mock("../../server/settings", () => ({ writesAllowed: mocks.writes }));
vi.mock("../../server/oms-api/client", () => ({
  bridgeRequest: mocks.bridge,
  verifyBinding: mocks.verify,
  databaseFingerprint: () => "fixture",
}));

it("enforces binding and Allow writes before applying the combined policy", async () => {
  const target = { profileId: "stage", revision: 1 };
  const state = {
    ips: "",
    exceptions: "GET /status",
    version: "a".repeat(64),
    applied: true,
  };
  const url = "http://localhost/api/access-policy?profileId=stage&revision=1";
  const save = () =>
    POST(
      new Request(url, {
        method: "POST",
        body: JSON.stringify({ ...target, ...state }),
      })
    );
  mocks.verify.mockResolvedValue({ actions: [] });
  await expect(save()).rejects.toMatchObject({ code: "feature_unavailable" });
  mocks.verify.mockResolvedValue({ actions: ["access-policy.manage"] });
  mocks.writes.mockReturnValue(false);
  await expect(save()).rejects.toMatchObject({ code: "writes_disabled" });
  expect(mocks.bridge).not.toHaveBeenCalled();
  mocks.bridge.mockResolvedValue(state);
  expect(await (await GET(new Request(url))).json()).toEqual(state);
  mocks.writes.mockReturnValue(true);
  expect(await (await save()).json()).toEqual(state);
  expect(mocks.verify).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    "fixture-db"
  );
  expect(mocks.resolve).toHaveBeenCalledWith(
    expect.anything(),
    target,
    "settings:write"
  );
  expect(mocks.bridge).toHaveBeenLastCalledWith(
    expect.anything(),
    expect.anything(),
    "commands",
    {
      action: "access-policy.manage",
      version: state.version,
      ips: "",
      exceptions: "GET /status",
    }
  );
});
