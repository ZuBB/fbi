import { describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { filterOutMessageHandler } from '../00-filter-out-message.handler.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (message: string): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt: '2026-06-22T20:00:00.000Z',
  originalEvent: {
    channel: channelName,
    tags: {},
    message,
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee: null,
    messageTypeString: null,
    messageType: null,
    message,
    meaning: null,
  },
});

describe('00 filterOutMessageHandler', () => {
  test('unknown recipe with recipes hint', () => {
    const message =
      '@gazdazubb, невідомий рецепт! !рецепти щоб побачити список';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('keeps no-boss reply for attack outcomes', () => {
    const message = '@gazdazubb, зараз немає боса!';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('unknown crop with available crops list', () => {
    const message =
      '@gazdazubb, невідома культура! Доступні: морква, картопля, цибуля, помідор, перець, часник, гарбуз';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('ready crops with harvest hint', () => {
    const message =
      '🌾 @gazdazubb, у тебе 1 дозрілих культур! !врожай (зігниють через ~23г)';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('keeps already-on-water confirmation for state projection', () => {
    const message = '@gazdazubb, ти вже на воді! Лови рибу або !повернутись 🚣';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps bank-only-ashore reply for command outcomes', () => {
    const message = '@gazdazubb, банк працює тільки на березі!';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps no-deposit reply for command outcomes', () => {
    const message = '@gazdazubb, у вас немає депозиту!';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps must-return-to-shore reply for command outcomes', () => {
    const message = '@gazdazubb, спочатку повернись на берег! 🚣';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('slot required', () => {
    const message =
      '@gazdazubb, вкажи слот: вудка, капелюх, чоботи, штани, стілець, рукавички, гарпун, амулет, перстень';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('keeps rod cooldown reply for command outcomes', () => {
    const message = '@papagelu, вудка ще сохне! Зачекай 40с 🎣';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('no seeds with bazaar or activity hint', () => {
    const message =
      '@gazdazubb, немає насіння! Купи на базарі або знайди під час активностей';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('keeps daily bonus already claimed for command outcomes', () => {
    const message =
      '@gazdazubb, ти вже отримав бонус сьогодні! Приходь завтра 🌅';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps deposit withdrawal cooldown for command outcomes', () => {
    const message = '@gazdazubb, зачекайте 1г 43хв після зняття вкладу!';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('guide link', () => {
    const message =
      '@gazdazubb, 📖 Повний гайд по рибалці: https://bot.neohomka.com/guide';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('sickle max level', () => {
    const message = '@gazdazubb, Серп вже максимального рівня! 💎';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('max level generic', () => {
    const message = '@gazdazubb, максимальний рівень Стілець!';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('shovel max level', () => {
    const message = '@gazdazubb, Лопата вже максимального рівня! 💎';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('not enough fur with current balance', () => {
    const message = '@gazdazubb, недостатньо хутра (у тебе 89913).';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('exploration cooldown minutes and seconds', () => {
    const message = '@gazdazubb, зачекай 4хв 43с перед наступною розвідкою!';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('unknown item with bazaar hint', () => {
    const message = '@gazdazubb, невідомий предмет! !базар';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('bazaar item missing with seed listing', () => {
    const message = '@gazdazubb, на базарі немає 🌱Насіння картоплі!';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('unknown item with inventory hint', () => {
    const message = '@gazdazubb, невідомий предмет! !інвентар';
    expect(filterOutMessageHandler.handle(createEnvelope(message))).toBeNull();
  });

  test('keeps currently-gathering reply for command outcomes', () => {
    const message = '@gazdazubb, ти зараз збираєш 🌿! Зачекай поки повернешся';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps no-scouted-position reply for command outcomes', () => {
    const message = '@gazdazubb, немає знайдених позицій! Спочатку !розвідка';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });

  test('keeps daily quest already completed for command outcomes', () => {
    const message =
      '@gazdazubb, ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅';
    expect(
      filterOutMessageHandler.handle(createEnvelope(message)),
    ).not.toBeNull();
  });
});
