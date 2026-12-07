export enum StreamStatus {
  Live = 'live',
  Offline = 'offline',
  Unknown = 'unknown',
}

export type UnansweredSends = {
  count: number;
  // The oldest send the game has not spoken after.
  since: Date | null;
};

type SilenceRule = { sends: number; silentMs: number };

// Both conditions must hold: sends alone arrive in bursts, and time alone
// passes while nobody asks the game anything. The default window stays under
// the startup drill's three-minute reply timeout, so a boot during an outage
// is paused before startup fails.
const DEFAULT_SENDS = 3;
const DEFAULT_SILENT_MS = 150_000;
// Twitch saying the stream is off makes less silence convincing. It is never
// enough alone: the game may well answer in an offline channel.
const OFFLINE_SENDS = 2;
const OFFLINE_SILENT_MS = 90_000;

const DEFAULT_RULE: SilenceRule = {
  sends: DEFAULT_SENDS,
  silentMs: DEFAULT_SILENT_MS,
};
const OFFLINE_RULE: SilenceRule = {
  sends: OFFLINE_SENDS,
  silentMs: OFFLINE_SILENT_MS,
};

export const isGameSilent = (
  unanswered: UnansweredSends,
  stream: StreamStatus,
  now: Date,
): boolean => {
  const rule = stream === StreamStatus.Offline ? OFFLINE_RULE : DEFAULT_RULE;

  return (
    unanswered.since !== null &&
    unanswered.count >= rule.sends &&
    now.getTime() - unanswered.since.getTime() >= rule.silentMs
  );
};
