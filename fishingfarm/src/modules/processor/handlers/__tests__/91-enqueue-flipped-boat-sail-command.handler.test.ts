import { afterEach, describe, expect, test } from 'bun:test';

import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { FILLER_COMMANDS } from '../../../../shared/protocol/commands/filler.js';
import {
  commands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { createEnqueueFlippedBoatSailCommandHandler } from '../91-enqueueing/enqueue-flipped-boat-sail-command.case.js';

const channelName = `#${FISHING_BOT_NAME}`;

const createEnvelope = (
  addressee = '@gazdazubb',
  messageType: BotsMessageType | null = BotsMessageType.PUSHED_TO_SHORE,
  occuredAt = '2026-07-08T10:04:47.016Z',
): MessageEventEnvelope => ({
  messageId: 'message-1',
  occuredAt,
  originalEvent: {
    channel: channelName,
    tags: {},
    message:
      '🌊 Хвиля перевернула човен @gazdazubb! Прибило до берега з 27 рибами (+9271💰) 🚣',
    self: false,
  },
  transformedEvent: {
    author: FISHING_BOT_NAME,
    addressee,
    messageTypeString: '🌊',
    messageType,
    message:
      'Хвиля перевернула човен @gazdazubb! Прибило до берега з 27 рибами (+9271💰) 🚣',
    meaning: null,
  },
});

describe('createEnqueueFlippedBoatSailCommandHandler', () => {
  const databases = new Set<ReturnType<typeof createInMemoryDatabase>>();
  afterEach(() => {
    for (const db of databases) closeInMemoryDatabase(db);
    databases.clear();
  });

  test('queues sail command with top priority for configured player', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger(), () =>
      Date.parse('2026-07-08T10:04:47.016Z'),
    );
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      scheduler,
    });

    await handler.handle(createEnvelope());

    expect(scheduler.urgent.list().map((row) => row.message)).toEqual([
      'виплисти',
    ]);
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({ id: 'water-recovery' }),
    );
  });

  test('ignores other players and unrelated messages', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger());
    const handler = createEnqueueFlippedBoatSailCommandHandler({
      scheduler,
    });

    await handler.handle(createEnvelope('@someoneelse'));
    await handler.handle(createEnvelope('@gazdazubb', null));

    expect(scheduler.urgent.list()).toEqual([]);
  });

  test('stays ashore after a human return response', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger());
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });

    await handler.handle(
      createEnvelope('@gazdazubb', BotsMessageType.END_FISHING),
    );

    expect(scheduler.urgent.list()).toEqual([]);
    expect(scheduler.timed.list()).toEqual([]);
  });

  test('recovers after a return command sent by the scheduler', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-08T10:04:46.016Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });
    scheduler.urgent.appendMessage({
      channel: channelName,
      message: commands[FishingCommands.RETURN].text,
    });
    const returned = await scheduler.claimNext();
    scheduler.markSent(returned!);

    nowMs += 1_000;
    await handler.handle(
      createEnvelope(
        '@gazdazubb',
        BotsMessageType.END_FISHING,
        new Date(nowMs).toISOString(),
      ),
    );

    expect(scheduler.urgent.list().map((row) => row.message)).toEqual([
      commands[FishingCommands.SAIL].text,
    ]);
    expect(scheduler.timed.list()).toContainEqual(
      expect.objectContaining({ id: 'water-recovery' }),
    );
  });

  test('recovers when a return response resolves uncertain delivery', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-08T10:04:46.016Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });
    scheduler.urgent.appendMessage({
      channel: channelName,
      message: commands[FishingCommands.RETURN].text,
    });
    const returned = await scheduler.claimNext();
    scheduler.markDeliveryUnknown(returned!, 'USERSTATE timeout');

    nowMs += 1_000;
    await handler.handle(
      createEnvelope(
        '@gazdazubb',
        BotsMessageType.END_FISHING,
        new Date(nowMs).toISOString(),
      ),
    );

    expect(scheduler.urgent.list().map((row) => row.message)).toEqual([
      commands[FishingCommands.SAIL].text,
    ]);
  });

  test('does not correlate a stale automated return', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-08T10:04:00.000Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });
    scheduler.urgent.appendMessage(commands[FishingCommands.RETURN].text);
    const returned = await scheduler.claimNext();
    scheduler.markSent(returned!);

    nowMs += 30_001;
    await handler.handle(
      createEnvelope(
        '@gazdazubb',
        BotsMessageType.RETURN_FROM_FISHING,
        new Date(nowMs).toISOString(),
      ),
    );

    expect(scheduler.urgent.list()).toEqual([]);
    expect(scheduler.timed.list()).toEqual([]);
  });

  test('cancels existing recovery after a human return response', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    const scheduler = new MessageScheduler(db, createNoopLogger());
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });
    await handler.handle(createEnvelope());

    await handler.handle(
      createEnvelope('@gazdazubb', BotsMessageType.END_FISHING),
    );

    expect(scheduler.urgent.list()).toEqual([]);
    expect(scheduler.timed.list()).toEqual([]);
  });

  test('backs off retries and stops them after water confirmation', async () => {
    const db = createInMemoryDatabase();
    databases.add(db);
    let nowMs = Date.parse('2026-07-08T10:04:47.016Z');
    const scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    const handler = createEnqueueFlippedBoatSailCommandHandler({ scheduler });
    await handler.handle(createEnvelope());
    const initial = await scheduler.claimNext();
    scheduler.markSent(initial!);

    nowMs += 2_000;
    expect(scheduler.materializeDueActions()).toBe(1);
    const filler = await scheduler.claimNext();
    expect(FILLER_COMMANDS).toContain(
      filler?.message as (typeof FILLER_COMMANDS)[number],
    );
    scheduler.markSent(filler!);
    nowMs += 1_000;
    const retry = await scheduler.claimNext();
    expect(retry?.message).toBe('виплисти');
    scheduler.markSent(retry!);
    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 4_000));

    nowMs += 4_000;
    expect(scheduler.materializeDueActions()).toBe(1);
    const secondFiller = await scheduler.claimNext();
    expect(FILLER_COMMANDS).toContain(
      secondFiller?.message as (typeof FILLER_COMMANDS)[number],
    );
    scheduler.markSent(secondFiller!);
    nowMs += 1_000;
    const secondRetry = await scheduler.claimNext();
    scheduler.markSent(secondRetry!);
    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 6_000));

    nowMs += 6_000;
    expect(scheduler.materializeDueActions()).toBe(1);
    const cappedFiller = await scheduler.claimNext();
    expect(FILLER_COMMANDS).toContain(
      cappedFiller?.message as (typeof FILLER_COMMANDS)[number],
    );
    scheduler.markSent(cappedFiller!);
    nowMs += 1_000;
    const cappedRetry = await scheduler.claimNext();
    scheduler.markSent(cappedRetry!);
    expect(scheduler.timed.list()[0]?.nextAt).toEqual(new Date(nowMs + 6_000));

    await handler.handle(
      createEnvelope('@gazdazubb', BotsMessageType.BOAT_LEFT_MARINA),
    );
    expect(scheduler.timed.list()).toEqual([]);
  });
});
