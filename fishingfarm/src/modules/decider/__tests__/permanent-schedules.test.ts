import { describe, expect, test } from 'bun:test';

import {
  calculateCommandRepeatIntervalMs,
  getNextHourlyCommandRunAtMs,
  getInitialHourlyWeatherRunAtMs,
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  shouldIssueWeatherOnStart,
} from '../permanent-schedules.js';
import type { LoggerInstance } from '../../../shared/index.js';
import { commands as fishingCommands, FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { commands as socialCommands, SocialCommands } from '../../../shared/protocol/commands/social.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

describe('permanent schedules', () => {
  test('generic hourly commands run at the first second of the hour', () => {
    const runAtMs = getNextHourlyCommandRunAtMs(new Date(2026, 6, 7, 10, 30, 0, 0));

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 1, 0).getTime());
  });

  test('weather runs at second 20 of the hour', () => {
    const runAtMs = getNextHourlyWeatherRunAtMs(new Date(2026, 6, 7, 10, 30, 0, 0));

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 20, 0).getTime());
  });

  test('weather registration includes the current exact hourly slot', () => {
    expect(getInitialHourlyWeatherRunAtMs(new Date(2026, 6, 7, 11, 0, 20, 500)))
      .toBe(new Date(2026, 6, 7, 11, 0, 20, 0).getTime());
    expect(getInitialHourlyWeatherRunAtMs(new Date(2026, 6, 7, 11, 0, 21, 0)))
      .toBe(new Date(2026, 6, 7, 12, 0, 20, 0).getTime());
  });

  test('weather startup issue excludes the five minutes before the hourly slot', async () => {
    const messages: string[] = [];
    const enqueueOutgoingMessage = async (message: string) => {
      messages.push(message);
    };

    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 10, 55, 19, 0),
    });
    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 10, 55, 20, 0),
    });
    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 11, 0, 20, 0),
    });
    await issuePermanentCommandsDueOnStart({
      enqueueOutgoingMessage,
      logger,
      now: new Date(2026, 6, 7, 11, 0, 21, 0),
    });

    expect(messages).toEqual(['!погода', '!погода']);
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 10, 59, 59, 0))).toBe(false);
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 11, 0, 20, 0))).toBe(false);
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 11, 0, 21, 0))).toBe(true);
  });

  test('uses the command fishing repeat interval by default', () => {
    expect(
      calculateCommandRepeatIntervalMs(fishingCommands[FishingCommands.FISHING], {}),
    ).toBe(5 * 60 * 1000);
  });

  test('allows overriding the fishing cooldown in seconds', () => {
    expect(calculateCommandRepeatIntervalMs(
      fishingCommands[FishingCommands.FISHING],
      { FISHING_COMMAND_COOLDOWN: '210' },
    )).toBe(210_000);
  });

  test('does not apply the fishing override to other commands', () => {
    expect(calculateCommandRepeatIntervalMs(
      socialCommands[SocialCommands.SCOUT],
      { FISHING_COMMAND_COOLDOWN: '210' },
    )).toBe(300_000);
  });
});
