/**
 * Notes when each line of a stream begins, for showing a time beside each
 * line of a run's output. A line begins with its first character, so a
 * trailing newline starts nothing until more output arrives.
 */
export const createLineTimes = () => {
  let atLineStart = true;
  let pending: number[] = [];
  return {
    push(text: string, now: number): void {
      let from = 0;
      while (from < text.length) {
        if (atLineStart) {
          pending.push(now);
          atLineStart = false;
        }
        const end = text.indexOf("\n", from);
        if (end < 0) {
          return;
        }
        atLineStart = true;
        from = end + 1;
      }
    },
    /** Times noted since the last call. */
    take(): number[] {
      const times = pending;
      pending = [];
      return times;
    },
  };
};

/** How many lines begin before `end` in `text`. */
const linesBeginningBefore = (text: string, end: number): number => {
  const limit = Math.min(end, text.length);
  if (limit <= 0) {
    return 0;
  }
  let count = 1;
  let at = text.indexOf("\n");
  while (at >= 0 && at + 1 < limit) {
    count += 1;
    at = text.indexOf("\n", at + 1);
  }
  return count;
};

/**
 * The times of the lines that begin at or after `offset` in `output`. Times
 * noted for output not stored yet, or cut by the output limit, are left out.
 */
export const lineTimesFrom = (
  output: string,
  times: unknown,
  offset: number
): number[] => {
  if (!Array.isArray(times)) {
    return [];
  }
  return times
    .slice(
      linesBeginningBefore(output, offset),
      linesBeginningBefore(output, output.length)
    )
    .filter((time): time is number => typeof time === "number");
};
