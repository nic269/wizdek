export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

/** The code an auth server error carries, if any. */
export const authErrorCode = (error: unknown) =>
  error && typeof error === "object" && "code" in error
    ? String(error.code)
    : "";

/** A readable message from an auth server error, or the fallback. */
export const authErrorMessage = (error: unknown, fallback: string) =>
  error &&
  typeof error === "object" &&
  "message" in error &&
  typeof error.message === "string" &&
  error.message
    ? error.message
    : fallback;

const WHITESPACE = /\s+/;

/** The first name a welcome line greets, from a full name. */
export const firstName = (name: string) =>
  name.trim().split(WHITESPACE)[0] ?? "";

/**
 * Thrown by an auth action whose check already marked its field: the action
 * stops without an alert.
 */
export class QuietStop extends Error {
  constructor() {
    super("Stopped by a field check");
    this.name = "QuietStop";
  }
}
