import { notifyAction } from "@repo/design-system";

export function notifyLoad<T>(request: Promise<T>, label: string) {
  return notifyAction(request, {
    error: `Could not load ${label}.`,
    loading: `Loading ${label}…`,
    success: `Loaded ${label}`,
  });
}
