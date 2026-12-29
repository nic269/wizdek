export function operationInterval(operations?: { state: string }[]) {
  return operations?.some(
    ({ state }) => state === "accepted" || state === "running"
  )
    ? 15_000
    : 120_000;
}

export function workflowInterval(
  enabled: boolean,
  runs?: { status: string }[]
) {
  if (!enabled) {
    return false;
  }
  return runs?.some(({ status }) => status.toUpperCase() === "RUNNING")
    ? 10_000
    : 60_000;
}
