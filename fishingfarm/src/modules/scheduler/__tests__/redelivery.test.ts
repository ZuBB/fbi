import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { eq } from 'drizzle-orm';

import {
  deliveryAttempts,
  outgoingCommands,
} from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { DeliveryMode } from '../../../shared/protocol/commands/delivery-mode.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { MessageScheduler } from '../message-scheduler.js';
import type { ClaimedSchedulerMessage } from '../scheduler.types.js';
import { parseOutgoingId } from '../scheduler.utils.js';

const T0 = Date.parse('2026-10-30T00:03:30.000Z');
const PLAYER = '@plainvale';
const OTHER = '@thirdfile';
const UNCONFIRMED = 'Did not receive command in time (Command: USERSTATE)';
const DUPLICATE = 'Message dropped: msg_duplicate';

describe('ensure-mode redelivery', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let clock: number;
  let scheduler: MessageScheduler;

  const queue = (
    message: string,
    executionId: string,
    deliveryMode: DeliveryMode | undefined = DeliveryMode.Ensure,
    playerId = PLAYER,
  ): string =>
    scheduler.urgent.appendMessage({
      message,
      playerId,
      executionId,
      expiresAt: new Date(clock + 30_000),
      deliveryMode,
    });

  const statusOf = (id: string): string | undefined =>
    db
      .select({ status: outgoingCommands.status })
      .from(outgoingCommands)
      .where(eq(outgoingCommands.id, parseOutgoingId(id)!))
      .get()?.status;

  const claim = async (playerId = PLAYER): Promise<ClaimedSchedulerMessage> =>
    (await scheduler.claimNext(playerId))!;

  // Sends and loses the confirmation, then lets the resend delay pass.
  const loseConfirmation = (message: ClaimedSchedulerMessage): void => {
    scheduler.markUnconfirmed(message, UNCONFIRMED);
    clock += 1_000;
  };

  beforeEach(() => {
    db = createInMemoryDatabase();
    clock = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => clock);
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('resends the same row and text a second after Twitch stays silent', async () => {
    const id = queue('повернутись', 'e1');
    const first = await claim();

    scheduler.markUnconfirmed(first, UNCONFIRMED);
    expect(statusOf(id)).toBe('redelivering');

    clock += 999;
    expect(await scheduler.claimNext(PLAYER)).toBeNull();

    clock += 1;
    expect(await claim()).toMatchObject({
      id,
      message: 'повернутись',
      attemptCount: 2,
      resend: true,
    });
  });

  test("holds the player's newer commands but not other players'", async () => {
    queue('повернутись', 'e1');
    scheduler.markUnconfirmed(await claim(), UNCONFIRMED);
    queue('профіль', 'e2');
    queue('профіль', 'e3', DeliveryMode.Report, OTHER);

    expect(await scheduler.claimNext(PLAYER)).toBeNull();
    expect(await claim(OTHER)).toMatchObject({ executionId: 'e3' });

    clock += 1_000;
    expect(await claim()).toMatchObject({ executionId: 'e1', resend: true });
  });

  test('gives up after the third unconfirmed resend', async () => {
    const id = queue('повернутись', 'e1');

    loseConfirmation(await claim());
    loseConfirmation(await claim());
    loseConfirmation(await claim());
    const third = await claim();

    expect(third).toMatchObject({ attemptCount: 4, resend: true });
    scheduler.markUnconfirmed(third, UNCONFIRMED);

    expect(statusOf(id)).toBe('delivery_unknown');
  });

  test('counts a duplicate on a resend as the original having landed', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());

    scheduler.markFailed(await claim(), DUPLICATE, true);

    expect(statusOf(id)).toBe('sent');
    expect(
      db
        .select({ outcome: deliveryAttempts.outcome })
        .from(deliveryAttempts)
        .all()
        .map((row) => row.outcome),
    ).toContain('duplicate_confirmed');
  });

  test('retries a duplicate on a first attempt as before', async () => {
    const id = queue('повернутись', 'e1');

    scheduler.markFailed(await claim(), DUPLICATE, true);

    expect(statusOf(id)).toBe('pending');
  });

  test('keeps waiting for a resend after another refusal of the resend', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());

    scheduler.markFailed(await claim(), 'Message dropped: msg_ratelimit');

    expect(statusOf(id)).toBe('redelivering');
  });

  test('returns a released resend without using it up', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());

    scheduler.releaseClaim(await claim(), 'connection changed');

    expect(statusOf(id)).toBe('redelivering');
    expect(await claim()).toMatchObject({ attemptCount: 2, resend: true });
  });

  test('gives up once no resend can start within the window', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());
    clock += 25_000;

    queue('профіль', 'e2');

    expect(await claim()).toMatchObject({ executionId: 'e2' });
    expect(statusOf(id)).toBe('delivery_unknown');
  });

  test('gives up when a pause holds its lane', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());

    scheduler.pause('fishing-police', PLAYER);

    expect(await scheduler.claimNext(PLAYER)).toBeNull();
    expect(statusOf(id)).toBe('delivery_unknown');
  });

  test('yields to a waiting emergency command', async () => {
    const id = queue('повернутись', 'e1');
    loseConfirmation(await claim());

    scheduler.emergency.appendMessage({ message: '!6', playerId: PLAYER });

    expect(await claim()).toMatchObject({ message: '!6', source: 'emergency' });
    expect(statusOf(id)).toBe('delivery_unknown');
  });

  test('leaves a report-mode command unknown at once', async () => {
    const id = queue('повернутись', 'e1', DeliveryMode.Report);

    scheduler.markUnconfirmed(await claim(), UNCONFIRMED);

    expect(statusOf(id)).toBe('delivery_unknown');
  });

  test('counts the send gap from the confirmation, not the attempt', async () => {
    queue('повернутись', 'e1', DeliveryMode.Report);
    const sent = await claim();
    clock += 400;

    scheduler.markSent(sent);
    clock += 600;

    expect(scheduler.millisecondsUntilNextAttempt(PLAYER)).toBe(1_400);
  });

  test('keeps the send gap before a resend that is due sooner', async () => {
    queue('повернутись', 'e1');
    loseConfirmation(await claim());

    expect(scheduler.millisecondsUntilNextAttempt(PLAYER)).toBe(1_000);
  });
});
