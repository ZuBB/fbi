import { describe, expect, test } from 'bun:test';

import {
  commands as fishingCommands,
  FishingCommands,
} from '../../../shared/protocol/commands/fishing.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../../shared/protocol/commands/social.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import {
  calculateCommandRepeatIntervalMs,
  getNextHourlyCommandRunAtMs,
  getInitialHourlyWeatherRunAtMs,
  getNextHourlyWeatherRunAtMs,
  issuePermanentCommandsDueOnStart,
  issueBuffsCommandOnStart,
  shouldIssueWeatherOnStart,
} from '../permanent-schedules.js';

const logger = createNoopLogger();

describe('permanent schedules', (): void => {
  test('generic hourly commands run at the first second of the hour', (): void => {
    const runAtMs = getNextHourlyCommandRunAtMs(
      new Date(2026, 6, 7, 10, 30, 0, 0),
    );

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 1, 0).getTime());
  });

  test('weather runs at second 20 of the hour', (): void => {
    const runAtMs = getNextHourlyWeatherRunAtMs(
      new Date(2026, 6, 7, 10, 30, 0, 0),
    );

    expect(runAtMs).toBe(new Date(2026, 6, 7, 11, 0, 20, 0).getTime());
  });

  test('weather registration includes the current exact hourly slot', (): void => {
    expect(
      getInitialHourlyWeatherRunAtMs(new Date(2026, 6, 7, 11, 0, 20, 500)),
    ).toBe(new Date(2026, 6, 7, 11, 0, 20, 0).getTime());
    expect(
      getInitialHourlyWeatherRunAtMs(new Date(2026, 6, 7, 11, 0, 21, 0)),
    ).toBe(new Date(2026, 6, 7, 12, 0, 20, 0).getTime());
  });

  test('weather startup issue excludes the five minutes before the hourly slot', async (): Promise<void> => {
    const messages: string[] = [];
    const enqueueOutgoingMessage = async (message: string): Promise<void> => {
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
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 10, 59, 59, 0))).toBe(
      false,
    );
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 11, 0, 20, 0))).toBe(
      false,
    );
    expect(shouldIssueWeatherOnStart(new Date(2026, 6, 7, 11, 0, 21, 0))).toBe(
      true,
    );
  });

  test('uses the command fishing repeat interval by default', (): void => {
    expect(
      calculateCommandRepeatIntervalMs(
        fishingCommands[FishingCommands.FISHING],
      ),
    ).toBe(5 * 60 * 1000);
  });

  test('uses the command repeat interval for other commands', (): void => {
    expect(
      calculateCommandRepeatIntervalMs(socialCommands[SocialCommands.SCOUT]),
    ).toBe(300_000);
  });

  test('requests general and boat buffs on startup', async () => {
    const messages: string[] = [];
    await issueBuffsCommandOnStart({
      enqueueOutgoingMessage: async (message): Promise<void> => {
        messages.push(message);
      },
      logger,
    });

    expect(messages).toEqual(['бафивсе', 'човен']);
  });
});
