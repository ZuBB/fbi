const MAXIMUM_DISPLAY_SECONDS = 5 * 60;

export type CountdownDisplay = {
  text: string;
  expired: boolean;
};

export function getCountdownDisplay(
  sendAt: string | null,
  nowMs = Date.now(),
): CountdownDisplay {
  if (!sendAt) return { text: '0:00', expired: true };

  const deadlineMs = Date.parse(sendAt);
  if (!Number.isFinite(deadlineMs) || deadlineMs <= nowMs) {
    return { text: '0:00', expired: true };
  }

  const seconds = Math.min(
    MAXIMUM_DISPLAY_SECONDS,
    Math.ceil((deadlineMs - nowMs) / 1000),
  );
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return {
    text: `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`,
    expired: false,
  };
}
