import { createLocalJobProvider } from "@repo/jobs";
import { expect, it, vi } from "vitest";
import { registerJobs } from "./jobs";

it("keeps interactive flow workers responsive and spaces out scheduled queue checks", () => {
  const provider = createLocalJobProvider();
  const registration = vi.spyOn(provider, "register");
  registerJobs(provider);
  expect(
    Object.fromEntries(
      registration.mock.calls.map(([job]) => [
        job.name,
        [job.pollingIntervalSeconds, job.workerConcurrency],
      ])
    )
  ).toEqual({
    "flow-run": [undefined, 4],
    "flow-schedule": [10, undefined],
    "function-schedule": [10, undefined],
    "database-backup": [5, undefined],
    "shopify.token-maintenance": [60, undefined],
    "organizations.maintenance": [60, undefined],
  });
});
