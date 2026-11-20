import { afterEach, describe, expect, test } from 'bun:test';

import {
  BadCatchesRepository,
  MuteProbesRepository,
  muteProbes,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { extractFishingMutePenaltyMeaning } from '../08-meaning-extractors/fishing-mute-penalty-meaning.extractor.js';
import { createProbeMuteCase } from '../91-enqueueing/probe-mute.case.js';

const CAUGHT_AT = '2026-11-18T10:00:00.000Z';
const MESSAGE = 'спіймав медузу-електрика! Вдарило струмом — мут 5 хв! ⚡🪼';

const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();

afterEach(() => {
  for (const db of databases) closeInMemoryDatabase(db);
  databases.clear();
});

const event: MessageEventEnvelope = {
  messageId: 'jelly',
  occuredAt: CAUGHT_AT,
  originalEvent: {} as MessageEventEnvelope['originalEvent'],
  transformedEvent: {
    author: 'homkasfishingbot',
    addressee: '@gazdazubb',
    messageTypeString: '🎣💀',
    messageType: BotsMessageType.FISHING_MUTE_PENALTY,
    message: MESSAGE,
    meaning: extractFishingMutePenaltyMeaning(MESSAGE),
  },
};

type Setup = {
  badCatches: BadCatchesRepository;
  db: ReturnType<typeof createInMemoryDatabase>;
  handler: ReturnType<typeof createProbeMuteCase>;
  scheduler: MessageScheduler;
};

const setUp = (enabled: boolean): Setup => {
  const db = createInMemoryDatabase();
  databases.add(db);
  const scheduler = new MessageScheduler(db, createNoopLogger(), () =>
    Date.parse(CAUGHT_AT),
  );
  const badCatches = new BadCatchesRepository(db);
  const handler = createProbeMuteCase({
    badCatches,
    enabled,
    findOwnPlayer: (addressee) => addressee,
    muteProbes: new MuteProbesRepository(db),
    scheduler,
  });
  return { badCatches, db, handler, scheduler };
};

describe('mute probes', () => {
  test('are not sent while the switch is off', async () => {
    const { badCatches, db, handler, scheduler } = setUp(false);
    badCatches.record({
      messageId: 'jelly',
      playerLogin: 'gazdazubb',
      playerId: '@gazdazubb',
      penalty: 'mute',
      variant: 'jellyfish',
      muteSeconds: 300,
      cooldownMultiplier: null,
      text: MESSAGE,
      occurredAt: CAUGHT_AT,
      createdAt: CAUGHT_AT,
    });

    await handler.handle(event);

    expect(scheduler.probe.list()).toEqual([]);
    expect(db.select().from(muteProbes).all()).toEqual([]);
  });

  test('need the bad catch on record', async () => {
    const { db, handler, scheduler } = setUp(true);

    await handler.handle(event);

    expect(scheduler.probe.list()).toEqual([]);
    expect(db.select().from(muteProbes).all()).toEqual([]);
  });
});
