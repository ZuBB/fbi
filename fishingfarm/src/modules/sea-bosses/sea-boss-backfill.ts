import {
  ObservationsRepository,
  type AppDatabase,
  type ObservationRow,
} from '../../infra/db/index.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../shared/protocol/chat.js';
import type { Logger } from '../../shared/services/logger.js';
import {
  extractSeaBossAppearedMeaning,
  extractSeaBossDefeatedMeaning,
  extractSeaBossFledMeaning,
  extractSeaBossHitMeaning,
} from '../processor/handlers/08-meaning-extractors/sea-boss-meaning.extractor.js';
import { createOwnPlayerLookup } from '../processor/handlers/_own-players.js';
import {
  createSeaBossRecorder,
  SEA_BOSS_MESSAGE_TYPES,
} from './sea-boss-recorder.js';

const EXTRACTORS: Partial<
  Record<BotsMessageType, (message: string) => StateMeaning | null>
> = {
  [BotsMessageType.SEA_MONSTER]: extractSeaBossAppearedMeaning,
  [BotsMessageType.SEA_MONSTER_TOOK_HIT]: extractSeaBossHitMeaning,
  [BotsMessageType.SEA_MONSTER_DEFEATED]: extractSeaBossDefeatedMeaning,
  [BotsMessageType.SEA_MONSTER_FLED]: extractSeaBossFledMeaning,
};
// Observations go back this far at most; retention prunes the rest.
const SINCE_THE_START = '';

// Rows recorded before the sea boss meaning existed carry none.
const readState = (row: ObservationRow): Record<string, unknown> | null => {
  if (row.meaning) {
    return JSON.parse(row.meaning) as Record<string, unknown>;
  }

  const type = row.type as BotsMessageType;

  return EXTRACTORS[type]?.(row.text)?.state ?? null;
};

// Replays the sea boss observations still kept through the recorder. Every
// step is idempotent, so it can run again at any time. Only our own players'
// hits were ever kept as observations.
export const backfillSeaBosses = (options: {
  db: AppDatabase;
  logger?: Logger;
  now?: () => Date;
}): number => {
  const recorder = createSeaBossRecorder({
    db: options.db,
    findOwnPlayer: createOwnPlayerLookup(options.db),
    logger: options.logger,
    now: options.now ?? ((): Date => new Date()),
  });
  const rows = new ObservationsRepository(options.db).since(
    [...SEA_BOSS_MESSAGE_TYPES],
    SINCE_THE_START,
  );

  for (const row of rows) {
    recorder.record({
      messageId: row.message_id,
      messageType: row.type as BotsMessageType,
      text: row.text,
      state: readState(row),
      addressee: row.player_id,
      occurredAt: row.occurred_at,
    });
  }

  return rows.length;
};
