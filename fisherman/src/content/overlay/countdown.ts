export type CountdownDisplay = {
  text: string;
  expired: boolean;
};

const EXPIRED: CountdownDisplay = { text: '0:00', expired: true };

function pad(value: number) {
  return value.toString().padStart(2, '0');
}

export function getCountdownDisplay(
  until: string | null,
  nowMs = Date.now(),
): CountdownDisplay {
  if (!until) return EXPIRED;

  const deadlineMs = Date.parse(until);
  if (!Number.isFinite(deadlineMs) || deadlineMs <= nowMs) return EXPIRED;

  const seconds = Math.ceil((deadlineMs - nowMs) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secondsText = pad(seconds % 60);
  if (hours === 0) return { text: `${minutes}:${secondsText}`, expired: false };
  return { text: `${hours}:${pad(minutes)}:${secondsText}`, expired: false };
}
