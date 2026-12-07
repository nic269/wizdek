/** The shortest password the auth server accepts. */
export const MIN_PASSWORD_LENGTH = 10;

const DIGIT = /\d/;
const SYMBOL = /[^A-Za-z0-9]/;
/** A password this long earns a point without the other rules. */
const LONG_PASSWORD = 14;

const LABELS = ["", "Weak", "Fair", "Good", "Strong"] as const;

/**
 * The sign-up meter: three rules (10+ characters, a number, a symbol), a
 * score of 1–4 from how many hold plus one for 14 or more characters, and
 * whether the password is strong enough to submit: 10 characters and Fair.
 */
export const passwordStrength = (password: string) => {
  const rules = [
    {
      label: `${MIN_PASSWORD_LENGTH}+ characters`,
      ok: password.length >= MIN_PASSWORD_LENGTH,
    },
    { label: "A number", ok: DIGIT.test(password) },
    { label: "A symbol", ok: SYMBOL.test(password) },
  ];
  const passed = rules.filter((rule) => rule.ok).length;
  const score = password
    ? Math.max(
        1,
        Math.min(4, passed + Number(password.length >= LONG_PASSWORD))
      )
    : 0;
  return {
    enough: password.length >= MIN_PASSWORD_LENGTH && score >= 2,
    label: LABELS[score] ?? "",
    rules,
    score,
  };
};
