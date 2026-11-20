import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

// Each way the game announces a new level, by its marker and opening:
// XP alone, up to level 10: '⬆️ @p досяг рівня 2 — Рибалка! 🎉';
// `!рівень`, which also spends expedition goods, from level 11 on:
// '🎉 @p підвищив рівень до 12! «Дослідник» | Витрачено: 💠Печерний діамантx2'.
const LEVEL_UPS: readonly (readonly [string, string])[] = [
  ['⬆️', 'досяг рівня'],
  ['🎉', 'підвищив рівень до'],
];

export const detectPlayerLeveledUpDetector: MessageTypeDetector = {
  check: (message: string, messageType: string | null): boolean =>
    LEVEL_UPS.some(
      ([marker, prefix]): boolean =>
        messageType === marker && message.startsWith(prefix),
    ),
  type: BotsMessageType.PLAYER_LEVELED_UP,
};
