import { describe, expect, test } from 'bun:test';

import { extractBoatMeaning } from '../boat-meaning.extractor.js';
import { extractCookedBuffMeaning } from '../cooked-buff-meaning.extractor.js';
import { extractEquipmentBoughtMeaning } from '../equipment-bought-meaning.extractor.js';

describe('source buff meanings', () => {
  test('parses equipment purchase cooldown directly', () => {
    expect(
      extractEquipmentBoughtMeaning(
        'купив 🥾 Шкіряні чоботи! -17% кулдаун',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({
      source: 'equipment:boots',
      effects: [{ type: 'cooldown', value: 17 }],
    });
  });

  test('parses amulet speed as concrete gathering and mining yields', () => {
    expect(
      extractEquipmentBoughtMeaning(
        'купив 🪶 Амулет! +12% швидк',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({
      source: 'equipment:amulet',
      effects: [
        { type: 'gathering-yield', value: 12 },
        { type: 'mining-yield', value: 12 },
      ],
    });
  });

  test('resolves every supported equipment slot through the equipment switch', () => {
    const cases = [
      ['🎣', 'equipment:rod'],
      ['👑', 'equipment:hat'],
      ['🎩', 'equipment:hat'],
      ['🥾', 'equipment:boots'],
      ['👖', 'equipment:pants'],
      ['🪑', 'equipment:chair'],
      ['🧤', 'equipment:gloves'],
      ['🗡️', 'equipment:harpoon'],
      ['🪶', 'equipment:amulet'],
      ['💍', 'equipment:ring'],
    ];
    for (const [icon, source] of cases) {
      expect(
        extractEquipmentBoughtMeaning(
          `купив ${icon} Річ! +5% XP`,
          '2026-07-17T10:00:00Z',
        )?.state,
      ).toMatchObject({ source });
    }
  });

  test('parses temporary cooked effect and keeps expiry in state', () => {
    expect(
      extractCookedBuffMeaning(
        'зварив Рідкісний еліксир! +20% рідкість на 8г (1/3 бафів) 🎉',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({
      mode: 'temporary',
      validTill: '2026-07-17T18:00:00.000Z',
      effects: [{ type: 'rareness', value: 20 }],
    });
  });

  test('uses the canonical recipe ID for Ukrainian dish names', () => {
    expect(
      extractCookedBuffMeaning(
        'зварив Грибна юшка! +12% рідкість на 4г (4/4 бафів) 🎉',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({ source: 'consumable:mushroom-soup' });
  });

  test('uses canonical IDs from both recipe catalogs', () => {
    expect(
      extractCookedBuffMeaning(
        'зварив Зілля сили! +15% хутро на 5г (1/4 бафів) 🎉',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({ source: 'consumable:strength-potion' });
    expect(
      extractCookedBuffMeaning(
        'зварив Гарбузовий пиріг! +15% XP на 6г (1/4 бафів) 🎉',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({ source: 'consumable:pumpkin-pie' });
  });

  test('ignores cooked buffs whose recipe is not in the catalog', () => {
    expect(
      extractCookedBuffMeaning(
        'зварив Невідома страва! +12% рідкість на 4г (1/4 бафів) 🎉',
        '2026-07-17T10:00:00Z',
      ),
    ).toBeNull();
  });

  test('stores boat capacity separately from its effects', () => {
    expect(
      extractBoatMeaning(
        '— Баркас (рів.2) | Ємність: 35 | +8% хутро, -8% кулдаун | Далі: ⛵ Шхуна',
        '2026-07-17T10:00:00Z',
      )?.state,
    ).toMatchObject({
      level: 2,
      capacity: 35,
      effects: [
        { type: 'money', value: 8 },
        { type: 'cooldown', value: 8 },
      ],
    });
  });
});
