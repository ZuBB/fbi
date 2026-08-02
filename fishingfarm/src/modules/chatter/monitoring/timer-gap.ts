export const calculateTimerGap = (
  elapsedMs: number,
  intervalMs: number,
): number => Math.max(0, elapsedMs - intervalMs);
