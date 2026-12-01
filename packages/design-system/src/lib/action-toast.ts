"use client";

import { toast } from "sonner";

interface ActionMessages<T> {
  error: string | ((cause: unknown) => string);
  loading: string;
  success: string | ((value: T) => string);
}

/** Track one user action while preserving its result and rejection for the caller. */
export function notifyAction<T>(
  request: Promise<T>,
  messages: ActionMessages<T>
): Promise<T> {
  toast.promise(request, {
    error: (cause: unknown) =>
      typeof messages.error === "function"
        ? { message: messages.error(cause) }
        : {
            description: cause instanceof Error ? cause.message : undefined,
            message: messages.error,
          },
    loading: messages.loading,
    success: messages.success,
  });
  return request;
}
