export interface LogLine {
  /** Seconds since the run started, such as "0.21"; null when not kept. */
  elapsed: string | null;
  text: string;
  /** When the line began, in epoch milliseconds. */
  time: number | null;
}

/**
 * Splits a run's output into lines and pairs each with the time it began,
 * counted from the run's start. Runs recorded before times were kept get
 * none.
 */
export const logLines = (
  output: string,
  times: readonly number[],
  /** A string when the run came through JSON. */
  startedAt: Date | string | null
): LogLine[] => {
  const lines = output.split("\n");
  if (lines.at(-1) === "") {
    lines.pop();
  }
  const start = startedAt ? new Date(startedAt).getTime() : (times[0] ?? 0);
  return lines.map((text, index) => {
    const time = times[index] ?? null;
    return {
      elapsed:
        time === null ? null : (Math.max(0, time - start) / 1000).toFixed(2),
      text,
      time,
    };
  });
};
