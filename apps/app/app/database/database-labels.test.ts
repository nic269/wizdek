import { describe, expect, it } from "vitest";
import {
  failureHint,
  hostOf,
  reachOf,
  restoreCommand,
  sslFromUrl,
  urlProblem,
} from "./database-labels";

const at = "2026-12-07T08:00:00Z";

describe("reachOf", () => {
  it("tells unknown, down and up apart", () => {
    expect(
      reachOf({
        lastCheckError: null,
        lastCheckLatencyMs: null,
        lastCheckedAt: null,
      }).label
    ).toBe("Not checked yet");
    expect(
      reachOf({
        lastCheckError: "boom",
        lastCheckLatencyMs: null,
        lastCheckedAt: at,
      }).state
    ).toBe("down");
    expect(
      reachOf({
        lastCheckError: null,
        lastCheckLatencyMs: 24,
        lastCheckedAt: at,
      }).label
    ).toBe("Reachable · 24 ms");
  });
});

describe("failureHint", () => {
  it("reads the likely cause from the error", () => {
    expect(
      failureHint('password authentication failed for user "x"')
    ).toContain("password");
    expect(failureHint("getaddrinfo ENOTFOUND db.example")).toContain(
      "host name"
    );
    expect(
      failureHint("The server does not support SSL connections")
    ).toContain("Require SSL");
    expect(failureHint("something else")).toBe("Check the URL and try again.");
  });
});

describe("restoreCommand", () => {
  it("writes one pg_restore line per file", () => {
    expect(restoreCommand(["a.dump", "b.dump"]).split("\n")).toEqual([
      'pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "a.dump"',
      'pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" "b.dump"',
    ]);
  });
});

describe("urlProblem", () => {
  it("accepts a full postgres URL and explains the rest", () => {
    expect(urlProblem("postgres://u:p@h:5432/db")).toBeNull();
    expect(urlProblem("postgresql://u@h/db?sslmode=require")).toBeNull();
    expect(urlProblem("postgres://h/db")).toContain("postgres://user");
    expect(urlProblem("not a url")).toContain("postgres://user");
    expect(urlProblem("mysql://u:p@h/db")).toContain("mysql");
  });
});

describe("sslFromUrl", () => {
  it("follows the URL's sslmode, and turns SSL off for this machine", () => {
    expect(sslFromUrl("postgres://u:p@h/db?sslmode=disable")).toBe(false);
    expect(sslFromUrl("postgres://u:p@h/db?sslmode=verify-full")).toBe(true);
    expect(sslFromUrl("postgres://u:p@localhost/db")).toBe(false);
    expect(sslFromUrl("postgres://u:p@db.example/db")).toBeNull();
    expect(sslFromUrl("nope")).toBeNull();
  });
});

describe("hostOf", () => {
  it("names the host, or falls back", () => {
    expect(hostOf("postgres://u:p@db.example:5432/x")).toBe("db.example");
    expect(hostOf("nope")).toBe("the database");
  });
});
