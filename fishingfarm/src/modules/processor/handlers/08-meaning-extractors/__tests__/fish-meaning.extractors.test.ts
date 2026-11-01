import { describe, expect, test } from 'bun:test';

import type { AquariumFish } from '../../../../../shared/protocol/fish.js';
import {
  AQUARIUM_PARTS,
  aquariumSummary,
  SMALL_AQUARIUM_KINDS,
  smallAquariumSummary,
} from '../../../testing/fish-chat-lines.js';
import { extractAchievementsListMeaning } from '../achievements-list-meaning.extractor.js';
import { extractAquariumMeaning } from '../aquarium-meaning.extractor.js';
import {
  extractAquariumPartMeaning,
  toAquariumGroup,
} from '../aquarium-part-meaning.extractor.js';
import { extractCaughtFishMeaning } from '../caught-fish-meaning.extractor.js';
import { extractNewSpeciesMeaning } from '../new-species-meaning.extractor.js';

// The pipeline strips the leading marker before the extractors run.
const PART_TEXTS = AQUARIUM_PARTS.map((part) => part.replace(/^🏛️ /u, ''));

// For a summary, the addressee goes too.
const summaryText = (summary: string): string =>
  summary.replace(/^🏛️ @\w+:? /u, '');

const partState = (index: number): Record<string, unknown> | undefined =>
  extractAquariumPartMeaning(PART_TEXTS[index] ?? '')?.state;

const partFish = (index: number): AquariumFish[] =>
  (partState(index)?.fish as AquariumFish[] | undefined) ?? [];

describe('extractCaughtFishMeaning', () => {
  test.each([
    [
      'зловив 🐟 Сом! +225 хутро (+34xp) 🚣5/110 🪱 ⏳17:38',
      {
        fishEmoji: '🐟',
        fishName: 'Сом',
        fur: 225,
        xp: 34,
        currentBoatLoad: 5,
        boatCapacity: 110,
      },
    ],
    [
      'зловив 🐸 Болотяний сом! +498 хутро! Рідкісна риба! 🌟 (+42xp) 🪱 ⏳10:48',
      { fishEmoji: '🐸', fishName: 'Болотяний сом', fur: 498, xp: 42 },
    ],
    [
      'ЗЛОВИВ ✨ Золота рибка!!! +9481 хутро! ЛЕГЕНДАРНИЙ УЛОВ! 🏆 (+981xp) 🚣14/110 🪱 ⏳19:08',
      {
        fishEmoji: '✨',
        fishName: 'Золота рибка',
        fur: 9481,
        xp: 981,
        currentBoatLoad: 14,
        boatCapacity: 110,
      },
    ],
    [
      'зловив ❄️ Альпійський сиг! +612 хутро! Рідкісна риба! 🌟 (+40xp) ⏳12:00',
      { fishEmoji: '❄️', fishName: 'Альпійський сиг', fur: 612, xp: 40 },
    ],
  ])('reads the fish from %s', (message, state) => {
    expect(extractCaughtFishMeaning(message)?.state).toEqual(state);
  });
});

describe('extractNewSpeciesMeaning', () => {
  test('reads the new kind and the aquarium progress', () => {
    expect(
      extractNewSpeciesMeaning(
        'НОВИЙ ВИД для акваріуму: 🌴 Мангровий Бичок! (40/69) 🏛️',
      )?.state,
    ).toEqual({
      fishEmoji: '🌴',
      fishName: 'Мангровий Бичок',
      caughtKinds: 40,
      totalKinds: 69,
    });
  });
});

describe('extractAchievementsListMeaning', () => {
  test.each([
    [
      '🎣Титан(15k🐟) 💎Корона(5k💎) 💰Мідас(50M💰)',
      { fishTier: '🎣Титан(15k🐟)', fishTotal: 15_000 },
    ],
    [
      '🎣Вправний(100🐟) 💎Збирач(50💎) 💰Магнат(500k💰)',
      { fishTier: '🎣Вправний(100🐟)', fishTotal: 100 },
    ],
    ['🎣Майстер(1.5k🐟)', { fishTier: '🎣Майстер(1.5k🐟)', fishTotal: 1_500 }],
    ['🎣Легенда(2M🐟)', { fishTier: '🎣Легенда(2M🐟)', fishTotal: 2_000_000 }],
    ['💎Збирач(50💎) 💰Магнат(500k💰)', { fishTier: null, fishTotal: null }],
  ])('reads the fishing tier from %s', (message, state) => {
    expect(extractAchievementsListMeaning(message).state).toEqual(state);
  });
});

describe('extractAquariumPartMeaning', () => {
  test('reads a part of one section', () => {
    const state = partState(0);
    const fish = partFish(0);

    expect(state?.part).toBe(1);
    expect(state?.parts).toBe(3);
    expect(fish).toHaveLength(38);
    expect(fish[0]).toEqual({ emoji: '🐟', name: 'Бичок', group: 'standard' });
    expect(fish).toContainEqual({
      emoji: '❄️',
      name: 'Альпійський сиг',
      group: 'standard',
    });
    expect(fish.every((kind) => kind.group === 'standard')).toBe(true);
  });

  test('switches sections in the middle of a part', () => {
    const fish = partFish(1);
    const groups = fish.map((kind) => kind.group);

    expect(fish).toHaveLength(24);
    expect(groups.filter((group) => group === 'standard')).toHaveLength(3);
    expect(groups.filter((group) => group === 'ep1')).toHaveLength(21);
    expect(fish[3]).toEqual({
      emoji: '🐠',
      name: 'Тропічний Окунь',
      group: 'ep1',
    });
  });

  test('reads extended prestige and lanterns from the last part', () => {
    const fish = partFish(2);

    expect(fish).toEqual([
      { emoji: '🐉', name: 'Дракон Рифів', group: 'ep1' },
      { emoji: '👑', name: 'Король Лагуни', group: 'ep1' },
      { emoji: '💠', name: 'Перлина Океану', group: 'ep1' },
      { emoji: '🐟', name: 'Місячний карась', group: 'lanterns' },
      { emoji: '🐟', name: 'Зоряний окунь', group: 'lanterns' },
      { emoji: '🐟', name: 'Повнолунний короп', group: 'lanterns' },
      { emoji: '🐟', name: 'Лотосова рибка', group: 'lanterns' },
      { emoji: '🐟', name: "Сяйво-в'юн", group: 'lanterns' },
    ]);
  });
});

describe('extractAquariumMeaning', () => {
  test('reads the kinds a short collection lists in its summary', () => {
    const fish = (
      extractAquariumMeaning(summaryText(smallAquariumSummary('linenmornings')))
        ?.state as { fish: AquariumFish[] } | undefined
    )?.fish;

    expect(fish).toHaveLength(SMALL_AQUARIUM_KINDS);
    expect(fish?.[0]).toEqual({
      emoji: '🐟',
      name: 'Бичок',
      group: 'standard',
    });
    expect(fish?.at(-1)).toEqual({
      emoji: '🐸',
      name: 'Болотяний сом',
      group: 'standard',
    });
  });

  test('has no meaning when the kinds follow in parts', () => {
    expect(
      extractAquariumMeaning(summaryText(aquariumSummary('gazdazubb'))),
    ).toBeNull();
  });
});

describe('toAquariumGroup', () => {
  test.each([
    ['🐟стандарт', 'standard'],
    ['✦ЕП', 'ep1'],
    ['✦ЕП2', 'ep2'],
    ['🏮ліхтарі', 'lanterns'],
    ['🎃гарбузи', '🎃гарбузи'],
  ])('maps %s to %s', (label, group) => {
    expect(toAquariumGroup(label)).toBe(group);
  });
});
