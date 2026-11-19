import type {
  ChannelModeration,
  ModerationEvent,
  TmiClient,
} from '../chatter-types.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';

type ModerationHandlers = {
  connection: ChatterConnectionController;
  handleModeration(event: ChannelModeration): void;
};

const MODERATION_VALUE = 'moderation';
const TIMEOUT_MODERATION = 'timeout';
const BAN_MODERATION = 'ban';

// Only timeouts and bans: Twitch's CLEARCHAT carries the length of a timeout.
const toChannelModeration = (
  event: ModerationEvent,
): ChannelModeration | null => {
  if (event.type === TIMEOUT_MODERATION) {
    return {
      kind: TIMEOUT_MODERATION,
      login: event.user.login,
      userId: event.user.id ?? null,
      durationSeconds: event.duration,
      occurredAtMs: event.timestamp,
    };
  }
  if (event.type === BAN_MODERATION) {
    return {
      kind: BAN_MODERATION,
      login: event.user.login,
      userId: event.user.id ?? null,
      durationSeconds: null,
      occurredAtMs: event.timestamp,
    };
  }
  return null;
};

export const registerModeration = (
  client: TmiClient,
  handlers: ModerationHandlers,
): (() => void) => {
  const listener = (event: ModerationEvent): void => {
    if (!handlers.connection.isActive(client)) return;
    const moderation = toChannelModeration(event);
    if (moderation) handlers.handleModeration(moderation);
  };

  client.on(MODERATION_VALUE, listener);
  return (): void => {
    client.off(MODERATION_VALUE, listener);
  };
};
