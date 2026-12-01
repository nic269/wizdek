export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Fills templates in JSON field values without changing keys or literal types. */
export const resolveFields = (
  fields: Record<string, unknown>,
  resolve: (text: string) => unknown
): Record<string, unknown> => {
  const visit = (value: unknown): unknown => {
    if (typeof value === "string") {
      return resolve(value);
    }
    if (Array.isArray(value)) {
      return value.map(visit);
    }
    return isRecord(value) ? resolveFields(value, resolve) : value;
  };
  return Object.fromEntries(
    Object.entries(fields).map(([key, value]) => [key, visit(value)])
  );
};
