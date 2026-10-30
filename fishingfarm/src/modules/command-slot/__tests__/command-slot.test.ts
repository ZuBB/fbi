import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { eq } from 'drizzle-orm';

import { PlayersRepository } from '../../../infra/db/index.js';
import { outgoingCommands } from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { DeliveryMode } from '../../../shared/protocol/commands/delivery-mode.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { OthersCommands } from '../../../shared/protocol/commands/others.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createRawMessageProcessor } from '../../processor/testing/raw-message-processor.js';
import { MessageScheduler } from '../../scheduler/index.js';
import { ResultReason } from '../command-result.js';
import { CommandSlot } from '../command-slot.js';

const P1 = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const P2 = {
  id: '@teammate_one',
  login: 'teammate_one',
  twitchUserId: '9000000001',
};
const T0 = Date.parse('2026-10-19T10:00:00.000Z');

describe('CommandSlot', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let clock: number;
  let scheduler: MessageScheduler;
  let slot: CommandSlot;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  const now = (): Date => new Date(clock);
  const advance = (ms: number): void => {
    clock += ms;
  };
  const reply = (text: string, offsetMs = 300): Promise<string> =>
    processRaw({
      text,
      at: new Date(clock + offsetMs),
      recordedAt: new Date(clock + offsetMs),
    });
  const claimAny = async (): ReturnType<MessageScheduler['claimNext']> =>
    (await scheduler.claimNext(P1.id)) ?? scheduler.claimNext(P2.id);
  const sendNext = async (): Promise<void> => {
    const claimed = await claimAny();
    if (claimed) scheduler.markSent(claimed);
  };
  const issue = (
    playerId: string,
    command = FishingCommands.SAIL,
    timeoutMs = 30_000,
  ): string =>
    slot.issue({
      playerId,
      runId: 'run',
      request: { command },
      timeoutMs,
      now: now(),
    });

  beforeEach(() => {
    db = createInMemoryDatabase();
    clock = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => clock);
    slot = new CommandSlot({
      channel: 'homkasfishingbot',
      db,
      dryRun: false,
      scheduler,
    });
    processRaw = createRawMessageProcessor({ db, scheduler });
    new PlayersRepository(db).ensure(P1);
    new PlayersRepository(db).ensure(P2);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('holds one command per player', () => {
    issue(P1.id);

    expect(() => issue(P1.id)).toThrow();
    expect(() => issue(P2.id)).not.toThrow();
  });

  test('settles with the first typed reply after the attempt, with evidence', async () => {
    await reply(
      '🛳️ @gazdazubb виплив! Галеон (110 риб) | !рибалка ловити, !повернутись здати 🎣',
      -10_000,
    );
    issue(P1.id);
    await sendNext();
    expect(slot.settle(P1.id, now(), false)).toMatchObject({ busy: true });

    const messageId = await reply(
      '@gazdazubb, ти вже на воді! Лови рибу або !повернутись 🚣',
    );
    advance(1_000);

    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      ok: true,
      outcome: CommandOutcome.AlreadyAtSea,
      messageId,
    });
  });

  test('keeps interleaved players apart', async () => {
    issue(P1.id);
    issue(P2.id);
    await sendNext();
    advance(1_000);
    await sendNext();

    await reply('⛏️ @teammate_one пішов у шахту на 5 хв 🪨');
    await reply(
      '@teammate_one, ти зараз в шахті ⛏️! Зачекай поки повернешся',
      400,
    );
    await reply(
      '@gazdazubb, ти зараз в галявині! Зачекай поки повернешся',
      500,
    );
    advance(1_000);

    expect(slot.settle(P2.id, now(), false).settled?.result).toMatchObject({
      outcome: CommandOutcome.InMine,
    });
    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      outcome: CommandOutcome.InMeadow,
    });
  });

  test('reports a recognized "no" as refused', async () => {
    issue(P1.id, FishingCommands.FISHING);
    await sendNext();
    await reply('@gazdazubb, вудка ще сохне! Зачекай 28с 🎣');
    advance(1_000);

    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      ok: false,
      reason: ResultReason.Refused,
      outcome: CommandOutcome.RodNotReady,
    });
  });

  test('times out without a reply, and a late reply changes nothing', async () => {
    issue(P1.id);
    await sendNext();
    await reply('@ortusss, ти вже на воді! Лови рибу або !повернутись 🚣');
    advance(29_000);
    expect(slot.settle(P1.id, now(), false).busy).toBe(true);

    advance(2_000);
    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      reason: ResultReason.Timeout,
    });

    await reply('@gazdazubb, ти вже на воді! Лови рибу або !повернутись 🚣');
    expect(slot.settle(P1.id, now(), false)).toMatchObject({
      busy: false,
      settled: null,
    });
  });

  test('does not count paused time toward the timeout', async () => {
    issue(P1.id);
    await sendNext();
    advance(10_000);
    slot.settle(P1.id, now(), false);
    advance(20_000);
    slot.settle(P1.id, now(), true);
    advance(15_000);

    expect(slot.settle(P1.id, now(), false).busy).toBe(true);
    advance(6_000);
    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      reason: ResultReason.Timeout,
    });
  });

  test('accepts a broadcast reply for a broadcast command', async () => {
    issue(P1.id, OthersCommands.WEATHER as never);
    await sendNext();
    await reply(
      '🌤️ Погода: 🌧️ Дощ | +30% улов | +19% рідкісні | ⏱️ закінчиться через 14хв',
    );
    advance(1_000);

    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      ok: true,
      outcome: CommandOutcome.Answered,
    });
  });

  test('never sends an expired command', async () => {
    issue(P1.id);
    advance(31_000);

    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      reason: ResultReason.NotSent,
      detail: 'expired',
    });
    expect(await claimAny()).toBeNull();
  });

  test('is uncertain when the connection failed mid-send', async () => {
    issue(P1.id);
    const claimed = (await claimAny())!;
    scheduler.markDeliveryUnknown(claimed, 'connection closed');

    expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
      reason: ResultReason.Uncertain,
    });
  });

  test('withdraws only a command that has not left yet', async () => {
    issue(P1.id);
    expect(slot.withdraw(P1.id, 'run', now())).toBe(true);
    expect(slot.pending(P1.id)).toBeNull();

    issue(P1.id);
    await sendNext();
    expect(slot.withdraw(P1.id, 'run', now())).toBe(false);
    expect(slot.pending(P1.id)).not.toBeNull();
  });

  describe('in ensure mode', () => {
    const SAILED =
      '🛳️ @gazdazubb виплив! Галеон (110 риб) | !рибалка ловити, !повернутись здати 🎣';

    const issueEnsure = (): string =>
      slot.issue({
        playerId: P1.id,
        runId: 'run',
        request: {
          command: FishingCommands.SAIL,
          delivery: DeliveryMode.Ensure,
        },
        timeoutMs: 30_000,
        now: now(),
      });

    const outboxStatus = (): string | undefined =>
      db
        .select({ status: outgoingCommands.status })
        .from(outgoingCommands)
        .get()?.status;

    test('stores the delivery mode with the outbox row', () => {
      issueEnsure();

      expect(
        db
          .select({ mode: outgoingCommands.delivery_mode })
          .from(outgoingCommands)
          .get()?.mode,
      ).toBe(DeliveryMode.Ensure);
    });

    test('stays busy while a resend may come, then is uncertain', async () => {
      issueEnsure();
      scheduler.markUnconfirmed((await claimAny())!, 'no USERSTATE');

      expect(slot.settle(P1.id, now(), false)).toMatchObject({
        busy: true,
        deadline: new Date(T0 + 25_000),
      });

      advance(25_000);

      expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
        reason: ResultReason.Uncertain,
      });
      expect(outboxStatus()).toBe('delivery_unknown');
    });

    test("matches the original's reply after its resend was a duplicate", async () => {
      issueEnsure();
      scheduler.markUnconfirmed((await claimAny())!, 'no USERSTATE');
      await processRaw({
        author: P1.login,
        text: 'виплисти',
        at: new Date(clock + 100),
        recordedAt: new Date(clock + 100),
      });
      const messageId = await reply(SAILED);
      advance(3_000);

      scheduler.markFailed(
        (await claimAny())!,
        'Message dropped: msg_duplicate',
        true,
      );

      expect(slot.settle(P1.id, now(), false).settled?.result).toMatchObject({
        ok: true,
        outcome: CommandOutcome.Departed,
        messageId,
      });
    });

    test('withdraws a command waiting for a resend as uncertain', async () => {
      issueEnsure();
      scheduler.markUnconfirmed((await claimAny())!, 'no USERSTATE');

      expect(slot.withdraw(P1.id, 'run', now())).toBe(true);
      expect(outboxStatus()).toBe('delivery_unknown');
    });

    test('leaves one waiting for a resend unknown on a new boot', async () => {
      issueEnsure();
      scheduler.markUnconfirmed((await claimAny())!, 'no USERSTATE');

      expect(slot.withdrawUnsent()).toBe(1);
      expect(outboxStatus()).toBe('delivery_unknown');
    });
  });

  test('records dry-run commands as skipped', () => {
    const dry = new CommandSlot({
      channel: 'homkasfishingbot',
      db,
      dryRun: true,
      scheduler,
    });
    dry.issue({
      playerId: P1.id,
      runId: null,
      request: { command: FishingCommands.SAIL },
      timeoutMs: 30_000,
      now: now(),
    });

    expect(
      db
        .select({ status: outgoingCommands.status })
        .from(outgoingCommands)
        .where(eq(outgoingCommands.player_id, P1.id))
        .get(),
    ).toEqual({ status: 'skipped' });
    expect(dry.settle(P1.id, now(), false).settled?.result).toMatchObject({
      reason: ResultReason.NotSent,
      detail: 'skipped',
    });
  });
});
