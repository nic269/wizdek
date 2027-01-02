const operationPattern =
  /^\s*(SELECT|INSERT|UPDATE|DELETE|BEGIN|COMMIT|ROLLBACK)\b/iu;
const tablePattern = /\b(?:FROM|UPDATE|INTO)\s+(?:"public"\.)?"(\w+)"/iu;

// Only emit identifiers from the generated schema, never SQL or parameters.
export function queryLabels(
  query: string,
  models: ReadonlyMap<string, string>
) {
  const operation = operationPattern.exec(query)?.[1]?.toUpperCase() ?? "OTHER";
  const table = tablePattern.exec(query)?.[1];
  return { operation, model: table ? models.get(table) : undefined };
}

// A process-wide scheduling sample, not a breakdown of an individual query.
export function sampleLoopDelay() {
  const interval = 100;
  let previous = performance.now();
  let lastDelay = 0;
  setInterval(() => {
    const now = performance.now();
    lastDelay = now - previous - interval;
    previous = now;
  }, interval).unref();
  return () =>
    Math.round(Math.max(0, lastDelay, performance.now() - previous - interval));
}
