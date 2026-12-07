import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';

// A Twitch timeout notice holds the player for the seconds Twitch names.
export const TWITCH_TIMEOUT_PAUSE = 'twitch-timeout';

// Holds everyone while the game does not answer; see modules/game-presence.
export const GAME_OFFLINE_PAUSE = 'game-offline';

// Hard pauses that probe-lane sends may pass, since testing what the pause
// stands for is their whole point: a Twitch mute, or a game that is gone.
export const PROBE_PASSABLE_PAUSE_REASONS: ReadonlySet<string> = new Set([
  BotsMessageType.FISHING_MUTE_PENALTY,
  TWITCH_TIMEOUT_PAUSE,
  GAME_OFFLINE_PAUSE,
]);
