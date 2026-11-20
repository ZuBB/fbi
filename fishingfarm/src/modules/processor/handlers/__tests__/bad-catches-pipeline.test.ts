import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import {
  badCatches,
  muteProbes,
  observations,
  outgoingCommands,
  PlayersRepository,
} from '../../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { DeliveryMode } from '../../../../shared/protocol/commands/delivery-mode.js';
import { createNoopLogger } from '../../../../shared/testing/noop-logger.js';
import { createMuteProbeResolverService } from '../../../mute-probes/mute-probe-resolver.js';
import { MessageScheduler } from '../../../scheduler/index.js';
import { badCatchLine } from '../../testing/bad-catch-lines.js';
import { createRawMessageProcessor } from '../../testing/raw-message-processor.js';
import { MUTE_END_MARGIN_MS } from '../91-enqueueing/pause-for-fishing-mute.case.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const T0 = Date.parse('2026-11-18T10:00:00.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const iso = (seconds: number): string => at(seconds).toISOString();

describe('bad catch tracking and mute probes', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let nowMs: number;
  let scheduler: MessageScheduler;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    nowMs = T0;
    scheduler = new MessageScheduler(db, createNoopLogger(), () => nowMs);
    processRaw = createRawMessageProcessor({
      db,
      now: () => new Date(nowMs),
      scheduler,
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  const probeRows = (): (typeof muteProbes.$inferSelect)[] =>
    db.select().from(muteProbes).orderBy(muteProbes.id).all();

  test('records our mute once, pauses past it, and schedules two probes', async () => {
    const line = badCatchLine('jellyfish', PLAYER.login);
    await processRaw({ text: line, at: at(0), id: 'jelly' });
    await processRaw({ text: line, at: at(0), id: 'jelly' });

    expect(db.select().from(badCatches).all()).toEqual([
      expect.objectContaining({
        message_id: 'jelly',
        player_login: 'gazdazubb',
        player_id: '@gazdazubb',
        penalty: 'mute',
        variant: 'jellyfish',
        mute_seconds: 300,
        cooldown_multiplier: null,
        occurred_at: iso(0),
      }),
    ]);
    expect(scheduler.getPauseState('@gazdazubb')).toEqual([
      expect.objectContaining({
        reason: BotsMessageType.FISHING_MUTE_PENALTY,
        until: new Date(T0 + 300_000 + MUTE_END_MARGIN_MS),
      }),
    ]);
    expect(
      scheduler.probe.list().map((row) => ({
        message: row.message,
        notBefore: row.next_attempt_at,
        expiresAt: row.expires_at,
        mode: row.delivery_mode,
        origin: row.origin_occurrence_id,
      })),
    ).toEqual([
      {
        message: '!гайд test-at-start',
        notBefore: iso(10),
        expiresAt: iso(18),
        mode: DeliveryMode.BestEffort,
        origin: 'mute-probe:jelly:start',
      },
      {
        message: '!гайд test-at-end',
        notBefore: iso(290),
        expiresAt: iso(298),
        mode: DeliveryMode.BestEffort,
        origin: 'mute-probe:jelly:end',
      },
    ]);
    expect(
      probeRows().map(({ stage, outcome, scheduled_at, expires_at }) => ({
        stage,
        outcome,
        scheduled_at,
        expires_at,
      })),
    ).toEqual([
      {
        stage: 'start',
        outcome: 'pending',
        scheduled_at: iso(10),
        expires_at: iso(18),
      },
      {
        stage: 'end',
        outcome: 'pending',
        scheduled_at: iso(290),
        expires_at: iso(298),
      },
    ]);
  });

  test('keeps the shortest mute probes apart and inside the mute', async () => {
    await processRaw({
      text: badCatchLine('toxic-algae', PLAYER.login),
      at: at(0),
      id: 'algae',
    });

    expect(
      probeRows().map(({ scheduled_at, expires_at }) => [
        scheduled_at,
        expires_at,
      ]),
    ).toEqual([
      [iso(10), iso(18)],
      [iso(50), iso(58)],
    ]);
  });

  test('records other players and rod slow-downs without pausing or probing', async () => {
    await processRaw({
      text: badCatchLine('chest', 'ortusss'),
      at: at(0),
      id: 'other-chest',
    });
    await processRaw({
      text: badCatchLine('anchor', PLAYER.login),
      at: at(5),
      id: 'anchor',
    });

    expect(
      db
        .select()
        .from(badCatches)
        .all()
        .map(
          ({
            player_id,
            penalty,
            variant,
            mute_seconds,
            cooldown_multiplier,
          }) => ({
            player_id,
            penalty,
            variant,
            mute_seconds,
            cooldown_multiplier,
          }),
        ),
    ).toEqual([
      {
        player_id: null,
        penalty: 'mute',
        variant: 'chest',
        mute_seconds: 180,
        cooldown_multiplier: null,
      },
      {
        player_id: '@gazdazubb',
        penalty: 'cooldown',
        variant: 'anchor',
        mute_seconds: null,
        cooldown_multiplier: 2,
      },
    ]);
    expect(scheduler.getPauseState('@gazdazubb')).toEqual([]);
    expect(probeRows()).toEqual([]);
    expect(
      db
        .select({ type: observations.type })
        .from(observations)
        .all()
        .map(({ type }) => type),
    ).toEqual([BotsMessageType.FISHING_COOLDOWN_PENALTY]);
  });

  test('resolves a refused probe as muted and an accepted one as not muted', async () => {
    const resolver = createMuteProbeResolverService({
      db,
      logger: createNoopLogger(),
      now: () => nowMs,
    });
    scheduler.urgent.appendMessage({ message: 'р', playerId: PLAYER.id });
    await processRaw({
      text: badCatchLine('jellyfish', PLAYER.login),
      at: at(0),
      id: 'jelly',
    });

    nowMs = T0 + 9_000;
    expect(await scheduler.claimNext(PLAYER.id)).toBeNull();

    nowMs = T0 + 10_000;
    const start = await scheduler.claimNext(PLAYER.id);
    expect(start).toEqual(
      expect.objectContaining({
        source: 'probe',
        message: '!гайд test-at-start',
      }),
    );
    if (!start) throw new Error('expected the start probe');
    scheduler.markFailed(
      start,
      'Message dropped: msg_timedout (You are timed out for 290 more seconds.)',
    );

    nowMs = T0 + 290_000;
    const end = await scheduler.claimNext(PLAYER.id);
    expect(end).toEqual(
      expect.objectContaining({
        source: 'probe',
        message: '!гайд test-at-end',
      }),
    );
    if (!end) throw new Error('expected the end probe');
    scheduler.markSent(end);

    nowMs = T0 + 291_000;
    resolver.tick();

    expect(
      probeRows().map(
        ({
          stage,
          outcome,
          attempted_at,
          remaining_seconds,
          measured_mute_seconds,
        }) => ({
          stage,
          outcome,
          attempted_at,
          remaining_seconds,
          measured_mute_seconds,
        }),
      ),
    ).toEqual([
      {
        stage: 'start',
        outcome: 'muted',
        attempted_at: iso(10),
        remaining_seconds: 290,
        measured_mute_seconds: 300,
      },
      {
        stage: 'end',
        outcome: 'not-muted',
        attempted_at: iso(290),
        remaining_seconds: null,
        measured_mute_seconds: null,
      },
    ]);
    // The mute still holds everything else.
    expect(
      db
        .select({
          lane: outgoingCommands.lane,
          status: outgoingCommands.status,
        })
        .from(outgoingCommands)
        .orderBy(outgoingCommands.id)
        .all(),
    ).toEqual([
      { lane: 'urgent', status: 'pending' },
      { lane: 'probe', status: 'failed' },
      { lane: 'probe', status: 'sent' },
    ]);
  });
});
