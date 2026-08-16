import { describe, expect, test } from 'bun:test';

import type { OccupationSnapshotsRepository } from '../../../../infra/db/index.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import { createHandleOccupationSnapshotsCase } from '../90-persistence/handle-occupation-snapshots.case.js';

const STARTED_AT = '2026-07-27T18:54:22.588Z';

const createEvent = (
  messageType: BotsMessageType | null,
  message: string,
): MessageEventEnvelope =>
  ({
    occuredAt: STARTED_AT,
    transformedEvent: {
      addressee: messageType ? '@GazdaZubb' : null,
      author: messageType ? 'homkasfishingbot' : 'gazdazubb',
      message,
      messageType,
    },
  }) as MessageEventEnvelope;

describe('occupation snapshot persistence', () => {
  test.each([
    ['5', '2026-07-27T18:59:22.588Z'],
    ['10', '2026-07-27T19:04:22.588Z'],
    ['120', '2026-07-27T20:54:22.588Z'],
    ['', '2026-07-27T18:59:22.588Z'],
    ['abc', '2026-07-27T18:59:22.588Z'],
    ['1.5', '2026-07-27T18:59:22.588Z'],
    ['17', '2026-07-27T18:59:22.588Z'],
    ['0', '2026-07-27T18:59:22.588Z'],
    ['-5', '2026-07-27T18:59:22.588Z'],
    ['125', '2026-07-27T18:59:22.588Z'],
  ])('validates duration %s', async (duration, finishingAt) => {
    const upserts: unknown[] = [];
    const handler = createHandleOccupationSnapshotsCase({
      upsert: (row: unknown) => upserts.push(row),
    } as unknown as OccupationSnapshotsRepository);
    const separator = duration ? ` ${duration}` : '';
    await handler.handle(
      createEvent(
        BotsMessageType.GATHERING_STARTED,
        `пішов на галявину на${separator} хв`,
      ),
    );

    expect(upserts).toEqual([
      {
        player: 'gazdazubb',
        type: 'primary',
        occupationName: 'gathering',
        startedAt: STARTED_AT,
        finishingAt,
      },
    ]);
  });

  test('stores sailing without a finishing time', async () => {
    const upserts: unknown[] = [];
    const handler = createHandleOccupationSnapshotsCase({
      upsert: (row: unknown) => upserts.push(row),
    } as unknown as OccupationSnapshotsRepository);
    await handler.handle(
      createEvent(BotsMessageType.BOAT_LEFT_MARINA, 'виплив у море'),
    );
    expect(upserts).toEqual([
      expect.objectContaining({
        occupationName: 'sailing',
        finishingAt: null,
      }),
    ]);
  });

  test('deletes only the occupation confirmed by the bot', async () => {
    const deletions: unknown[][] = [];
    const handler = createHandleOccupationSnapshotsCase({
      deleteMatching: (...args: unknown[]) => deletions.push(args),
    } as unknown as OccupationSnapshotsRepository);
    await handler.handle(
      createEvent(
        BotsMessageType.MINING_RETURNED,
        'повернувся з шахти достроково!',
      ),
    );
    await handler.handle(
      createEvent(BotsMessageType.PUSHED_TO_SHORE, 'викинуло на берег'),
    );
    await handler.handle(createEvent(null, 'стоп'));

    expect(deletions).toEqual([
      ['gazdazubb', 'primary', 'digging'],
      ['gazdazubb', 'primary', 'sailing'],
    ]);
  });

  test.each([
    BotsMessageType.RETURN_FROM_FISHING,
    BotsMessageType.END_FISHING,
    BotsMessageType.PUSHED_TO_SHORE,
  ])('ends sailing for %s', async (messageType) => {
    const deletions: unknown[][] = [];
    const handler = createHandleOccupationSnapshotsCase({
      deleteMatching: (...args: unknown[]) => deletions.push(args),
    } as unknown as OccupationSnapshotsRepository);

    await handler.handle(createEvent(messageType, 'shore confirmation'));

    expect(deletions).toEqual([['gazdazubb', 'primary', 'sailing']]);
  });
});
