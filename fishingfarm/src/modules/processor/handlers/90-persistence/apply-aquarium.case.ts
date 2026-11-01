import type {
  FishCatchesRepository,
  ObservationRow,
  ObservationsRepository,
} from '../../../../infra/db/index.js';
import { isFishingBotName } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type {
  AchievementsListMeaningState,
  AquariumFish,
  AquariumPartMeaningState,
} from '../../../../shared/protocol/fish.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import { fishSeedNotes, planFishSeed } from './fish-seed.js';

type ApplyAquariumOptions = {
  fishCatches: FishCatchesRepository;
  observations: ObservationsRepository;
  logger?: Logger;
  now: () => Date;
};

const HANDLER_NAME = 'apply-aquarium';
// The parts follow their summary within a second. Players ask a minute apart,
// so no other player's summary falls in this window.
const SUMMARY_WINDOW_MS = 10_000;

const parseState = (row: ObservationRow): unknown => {
  if (!row.meaning) {
    return null;
  }

  try {
    return JSON.parse(row.meaning) as unknown;
  } catch {
    return null;
  }
};

// The kinds in aquarium order once every part has arrived, in any order.
const collectFish = (
  current: AquariumPartMeaningState,
  recorded: readonly ObservationRow[],
): AquariumFish[] | null => {
  const parts = new Map<number, AquariumPartMeaningState>();

  for (const row of recorded) {
    const part = parseState(row) as AquariumPartMeaningState | null;

    if (part?.parts === current.parts) {
      parts.set(part.part, part);
    }
  }

  parts.set(current.part, current);

  const ordered = Array.from(
    { length: current.parts },
    (_, index): AquariumPartMeaningState | undefined => parts.get(index + 1),
  );

  if (ordered.some((part): boolean => part === undefined)) {
    return null;
  }

  return ordered.flatMap((part): AquariumFish[] => part?.fish ?? []);
};

// TEMPORARY (fish seeding): the one-time estimate from the achievements tier.
const seedFromAquarium = (
  options: ApplyAquariumOptions,
  playerId: string,
  fish: readonly AquariumFish[],
  at: string,
): void => {
  const { fishCatches, observations, logger } = options;

  if (fishCatches.isSeeded(playerId)) {
    return;
  }

  const achievements = observations.latest(playerId, [
    BotsMessageType.ACHIEVEMENTS_LIST,
  ]);

  if (!achievements) {
    logger?.warn(
      `Skipped fish seeding without an achievements reply: ${playerId}`,
    );
    return;
  }

  const tier = parseState(achievements) as AchievementsListMeaningState | null;
  const rows = planFishSeed({
    fish,
    fishTotal: tier?.fishTotal ?? null,
    existing: fishCatches.counts(playerId),
  });

  fishCatches.seed(
    playerId,
    rows,
    fishSeedNotes(at, tier?.fishTier ?? null),
    at,
  );
  logger?.info('Seeded fish catches', {
    playerId,
    kinds: rows.length,
    fishTotal: tier?.fishTotal ?? null,
  });
};

// Joins the aquarium summary, which names the player, with its numbered parts,
// which do not, and fills in the sections of the player's kinds.
export const createApplyAquariumCase = (
  options: ApplyAquariumOptions,
): MessageHandler => ({
  name: HANDLER_NAME,
  handle(data): MessageHandlerResult {
    const { author, meaning, messageType } = data.transformedEvent;

    if (
      !isFishingBotName(author) ||
      messageType !== BotsMessageType.AQUARIUM_PART ||
      !meaning
    ) {
      return data;
    }

    const { fishCatches, observations, now } = options;
    const windowStart = new Date(
      Date.parse(data.occuredAt) - SUMMARY_WINDOW_MS,
    ).toISOString();
    const summary = observations
      .since([BotsMessageType.AQUARIUM], windowStart)
      .filter(
        (row): boolean =>
          row.player_id !== null && row.occurred_at <= data.occuredAt,
      )
      .at(-1);

    if (!summary?.player_id) {
      return data;
    }

    // The current part is recorded after this case, so it is passed in.
    const fish = collectFish(
      meaning.state as AquariumPartMeaningState,
      observations.since([BotsMessageType.AQUARIUM_PART], summary.occurred_at),
    );

    if (!fish) {
      return data;
    }

    const at = now().toISOString();
    fishCatches.fillGroups(summary.player_id, fish, at);
    seedFromAquarium(options, summary.player_id, fish, at);

    return data;
  },
});
