import type { SeaBossesRepository, SeaBossRow } from '../../infra/db/index.js';
import type { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import type { Logger } from '../../shared/services/logger.js';

// A sea boss message as the processor or a replay of observations sees it.
export type SeaBossEvent = {
  messageId: string;
  messageType: BotsMessageType;
  text: string;
  // The parsed meaning; null when the text could not be read.
  state: Record<string, unknown> | null;
  // '@login' for a hit reply.
  addressee: string | null;
  occurredAt: string;
};

// What the recorder's steps share.
export type SeaBossContext = {
  bosses: SeaBossesRepository;
  // Our player's ID for a '@login', if it is ours.
  findOwnPlayer: (addressee: string | null) => string | null;
  logger?: Logger;
  now: () => Date;
};

export const describeBoss = (boss: SeaBossRow): Record<string, unknown> => ({
  seaBossId: boss.id,
  name: boss.name,
  appearedAt: boss.appeared_at,
  announcedHp: boss.announced_hp,
  announcedMinutes: boss.announced_minutes,
});
