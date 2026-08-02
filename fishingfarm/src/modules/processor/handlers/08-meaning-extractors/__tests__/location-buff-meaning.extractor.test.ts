import { describe, expect, test } from 'bun:test';

import { BotsMessageType } from '../../../../../shared/protocol/bots-message-type.js';
import { extractLocationBuffMeaning } from '../location-buff-meaning.extractor.js';

describe('extractLocationBuffMeaning', () => {
  test.each([
    [
      'знайшов 🚢 Затонулий корабель (+25% хутро)! Напиши !пересунутись',
      'Затонулий корабель',
      [{ type: 'money', value: 25 }],
    ],
    [
      "знайшов 🪨 Кам'яне дно (+5% рідкісність)! Напиши !пересунутись",
      "Кам'яне дно",
      [{ type: 'rareness', value: 5 }],
    ],
    [
      'знайшов 🐲 Дракончиковий грот (+10% хутро, +10% рідкісність)! Напиши !пересунутись',
      'Дракончиковий грот',
      [
        { type: 'money', value: 10 },
        { type: 'rareness', value: 10 },
      ],
    ],
  ])('parses scout location buffs', (message, spotName, buffs) => {
    expect(
      extractLocationBuffMeaning(message, BotsMessageType.INTELLIGENCE_RESULT)
        ?.state,
    ).toMatchObject({ spotName, buffs });
  });

  test('normalizes cooldown and parses an optional seed', () => {
    const result = extractLocationBuffMeaning(
      'знайшов ❄️ Крижане джерело (-15% кулдаун)! + 🥜Насіння часнику Напиши !пересунутись',
      BotsMessageType.INTELLIGENCE_RESULT,
    );
    expect(result?.state).toMatchObject({
      seed: 'Насіння часнику',
      buffs: [{ type: 'cooldown', value: 15 }],
    });
  });

  test('parses an authoritative relocation confirmation', () => {
    const result = extractLocationBuffMeaning(
      'переміщується на 🌲 Затоплений ліс (+20% хутро)! Бонус активний!',
      BotsMessageType.REPOSITION,
    );
    expect(result?.state).toMatchObject({
      spotName: 'Затоплений ліс',
      buffs: [{ type: 'money', value: 20 }],
    });
  });

  test('rejects unknown buff labels', () => {
    expect(
      extractLocationBuffMeaning(
        'знайшов 🏞️ Озеро (+5% досвід)!',
        BotsMessageType.INTELLIGENCE_RESULT,
      ),
    ).toBeNull();
  });
});
