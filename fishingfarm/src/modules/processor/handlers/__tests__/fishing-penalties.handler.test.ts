import { afterEach, describe, expect, test } from 'bun:test';

import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { extractFishingCooldownPenaltyMeaning } from '../08-meaning-extractors/fishing-cooldown-penalty-meaning.extractor.js';
import { extractFishingMutePenaltyMeaning } from '../08-meaning-extractors/fishing-mute-penalty-meaning.extractor.js';
import {
  createPauseForFishingMuteHandler,
  MUTE_END_MARGIN_MS,
} from '../91-enqueueing/pause-for-fishing-mute.case.js';

const ourPlayer = (addressee: string | null): string | null =>
  addressee === '@gazdazubb' ? addressee : null;

const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();

afterEach(() => {
  for (const db of databases) closeInMemoryDatabase(db);
  databases.clear();
});

// Messages as they reach the extractor: no marker, no addressee.
const mutes = [
  ['зачепив токсичну водорість! Мут 1 хв! ☣️🤢', 'toxic-algae', 1],
  [
    'спіймав медузу-електрика! Вдарило струмом — мут 5 хв! ⚡🪼',
    'jellyfish',
    5,
  ],
  ['наступив на морського їжака! Мут 1.5 хв! 🦔😵', 'urchin', 1.5],
  [
    'відкрив склянку зі злим духом! Дух розлютився — мут 10 хв! 😱',
    'spirit',
    10,
  ],
  ['знайшов скриню на дні... краще б не відкривав! Мут 3 хв! 📦😈', 'chest', 3],
  ['з води вилізла рука водяника! Мут 2 хв! 🧟💀', 'water-hand', 2],
  ['зачепив водорість! Мут 1,5 хв!', 'toxic-algae', 1.5],
] as const;

const rodPenalties = [
  [
    'витягнув проклятий якір! Вудка зламалась — кулдаун рибалки x2! ⚓💀',
    'anchor',
  ],
  [
    'побачив прокляту русалку! Вона заколдувала вудку — кулдаун x2! 🧜‍♀️🔮',
    'mermaid',
  ],
  [
    'витягнув чийсь телефон... він задзвонив і злякав всю рибу! Кулдаун x2! 📱😱',
    'phone',
  ],
] as const;

const mutePenaltyEvent = (
  message: string,
  addressee = '@gazdazubb',
): MessageEventEnvelope => ({
  messageId: 'mute-1',
  occuredAt: '2026-07-19T22:25:21.471Z',
  originalEvent: {} as MessageEventEnvelope['originalEvent'],
  transformedEvent: {
    author: 'homkasfishingbot',
    addressee,
    messageTypeString: '🎣💀',
    messageType: BotsMessageType.FISHING_MUTE_PENALTY,
    message,
    meaning: extractFishingMutePenaltyMeaning(message),
  },
});

describe('fishing penalty handling', () => {
  test('reads the variant and the mute minutes', () => {
    for (const [message, variant, durationMinutes] of mutes) {
      expect(extractFishingMutePenaltyMeaning(message)).toEqual({
        objectType: BotsMessageType.FISHING_MUTE_PENALTY,
        state: { penalty: 'mute', variant, durationMinutes },
      });
    }
  });

  test('keeps a bad catch without a readable mute as unknown', () => {
    for (const message of [
      'Мут хв!',
      'Мут 0 хв!',
      'Мут -1 хв!',
      'Мут багато хв!',
    ]) {
      expect(extractFishingMutePenaltyMeaning(message)).toEqual({
        objectType: BotsMessageType.FISHING_MUTE_PENALTY,
        state: { penalty: 'unknown', variant: 'unknown' },
      });
    }
  });

  test('reads the rod slow-downs and their multiplier', () => {
    for (const [message, variant] of rodPenalties) {
      expect(extractFishingCooldownPenaltyMeaning(message)).toEqual({
        objectType: BotsMessageType.FISHING_COOLDOWN_PENALTY,
        state: { penalty: 'cooldown', variant, cooldownMultiplier: 2 },
      });
    }
    expect(
      extractFishingCooldownPenaltyMeaning('витягнув щось! Кулдаун!').state,
    ).toEqual({
      penalty: 'cooldown',
      variant: 'unknown',
      cooldownMultiplier: null,
    });
  });

  test('hard-pauses only our player, a second past the mute, and extends it', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-30T10:00:00.000Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createPauseForFishingMuteHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
    });

    await handler.handle(
      mutePenaltyEvent('зачепив токсичну водорість! Мут 1 хв!'),
    );
    expect(scheduler.getPauseState()).toEqual([
      {
        reason: BotsMessageType.FISHING_MUTE_PENALTY,
        playerId: '@gazdazubb',
        scope: 'all',
        until: new Date(nowMs + 60_000 + MUTE_END_MARGIN_MS),
      },
    ]);

    // A shorter mute later never cuts the pause short.
    nowMs += 10_000;
    await handler.handle(mutePenaltyEvent('Мут 0.5 хв!'));
    expect(scheduler.getPauseState()[0]?.until).toEqual(
      new Date(Date.parse('2026-07-30T10:01:00.000Z') + MUTE_END_MARGIN_MS),
    );

    await handler.handle(mutePenaltyEvent('Мут 10 хв!', '@another_player'));
    expect(scheduler.getPauseState()).toHaveLength(1);
  });

  test('does not pause for a bad catch without a readable mute', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => 0);
    const handler = createPauseForFishingMuteHandler({
      findOwnPlayer: ourPlayer,
      scheduler,
    });

    await handler.handle(mutePenaltyEvent('витягнув щось дивне! 👀'));
    expect(scheduler.getPauseState()).toEqual([]);
  });
});
