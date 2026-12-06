import { toast as sonner } from "sonner";

/**
 * Sonner's toast, with failures that stay until dismissed. Successes leave
 * after the Toaster's 5 s.
 */
const error: typeof sonner.error = (message, data) =>
  sonner.error(message, { duration: Number.POSITIVE_INFINITY, ...data });

export const toast: typeof sonner = Object.assign(
  (...args: Parameters<typeof sonner>) => sonner(...args),
  sonner,
  { error }
);
