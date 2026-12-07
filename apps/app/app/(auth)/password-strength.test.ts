import { describe, expect, it } from "vitest";
import { passwordStrength } from "./password-strength";

describe("password strength", () => {
  it("has no score until something is typed", () => {
    expect(passwordStrength("")).toMatchObject({
      enough: false,
      label: "",
      score: 0,
    });
  });

  it("counts the rules that hold, plus a point for 14 characters", () => {
    expect(passwordStrength("abc").score).toBe(1);
    expect(passwordStrength("abcdefghij")).toMatchObject({
      enough: false,
      label: "Weak",
      score: 1,
    });
    expect(passwordStrength("abcdefghi1")).toMatchObject({
      enough: true,
      label: "Fair",
      score: 2,
    });
    expect(passwordStrength("Password123!")).toMatchObject({
      enough: true,
      label: "Good",
      score: 3,
    });
    expect(passwordStrength("Password12345!").label).toBe("Strong");
  });

  it("needs 10 characters however many rules hold", () => {
    expect(passwordStrength("Ab1!").enough).toBe(false);
    expect(passwordStrength("Ab1!xyz").rules.map((rule) => rule.ok)).toEqual([
      false,
      true,
      true,
    ]);
  });
});
