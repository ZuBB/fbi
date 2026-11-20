import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';

// A Twitch timeout notice holds the player for the seconds Twitch names.
export const TWITCH_TIMEOUT_PAUSE = 'twitch-timeout';

// Pauses that stand only for a Twitch mute. A mute probe is the one send that
// may pass them, since testing the mute is its whole point.
export const MUTE_PAUSE_REASONS: ReadonlySet<string> = new Set([
  BotsMessageType.FISHING_MUTE_PENALTY,
  TWITCH_TIMEOUT_PAUSE,
]);
