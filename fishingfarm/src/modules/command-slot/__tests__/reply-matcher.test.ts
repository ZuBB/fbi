import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { drizzle } from 'drizzle-orm/bun-sqlite';

import {
  ObservationsRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';
import { outgoingCommands } from '../../../infra/db/schema.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { BotsMessageType } from '../../../shared/protocol/bots-message-type.js';
import { commands } from '../../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ReplyMatcher } from '../reply-matcher.js';

type Moments = {
  sentAt?: number;
  lastAttemptAt?: number;
  firstAttemptAt?: number;
};

const PLAYER = '@gazdazubb';
const SAIL = commands[FishingCommands.SAIL];
const T0 = Date.parse('2026-10-19T10:00:00.000Z');

const iso = (offsetMs: number): string => new Date(T0 + offsetMs).toISOString();

describe('ReplyMatcher', () => {
  let db: AppDatabase;
  let queries: { sql: string; params: unknown[] }[];
  let matcher: ReplyMatcher;

  const observe = (options: {
    id: string;
    kind: 'game' | 'player';
    type?: BotsMessageType;
    text: string;
    atMs: number;
  }): void => {
    new ObservationsRepository(db).record({
      messageId: options.id,
      playerId: PLAYER,
      kind: options.kind,
      type: options.type ?? null,
      text: options.text,
      meaning: null,
      occurredAt: iso(options.atMs),
      recordedAt: iso(options.atMs + 100),
    });
  };
  const sent = (moments: Moments): void => {
    db.insert(outgoingCommands)
      .values({
        channel: 'homkasfishingbot',
        message: SAIL.text,
        player_id: PLAYER,
        status: 'sent',
        sent_at: moments.sentAt === undefined ? null : iso(moments.sentAt),
        last_attempt_at:
          moments.lastAttemptAt === undefined
            ? null
            : iso(moments.lastAttemptAt),
        first_attempt_at:
          moments.firstAttemptAt === undefined
            ? null
            : iso(moments.firstAttemptAt),
      })
      .run();
  };
  const findSailReply = (): ReturnType<ReplyMatcher['findReply']> =>
    matcher.findReply(PLAYER, SAIL, iso(0));

  beforeEach(() => {
    db = createInMemoryDatabase();
    queries = [];
    // Records the queries the matcher sends, to check their plans.
    const recorded = drizzle({
      client: db.$client,
      logger: {
        logQuery: (sql, params): void => {
          queries.push({ sql, params });
        },
      },
    });
    matcher = new ReplyMatcher(recorded, new ObservationsRepository(recorded));
    // The sail goes out at T0; its echo shows up as typed by the player.
    observe({ id: 'echo', kind: 'player', text: SAIL.text, atMs: 100 });
    observe({
      id: 'reply',
      kind: 'game',
      type: BotsMessageType.BOAT_LEFT_MARINA,
      text: 'boat left',
      atMs: 500,
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('calls a reply ambiguous when the player typed the command by hand', () => {
    expect(findSailReply()).toMatchObject({ ambiguous: true });
  });

  test('ignores a command that was ours by when it was sent', () => {
    sent({ sentAt: 80, lastAttemptAt: -5_000 });

    expect(findSailReply()).toMatchObject({ ambiguous: false });
  });

  test('ignores a command that was ours by its last attempt', () => {
    sent({ lastAttemptAt: 0 });

    expect(findSailReply()).toMatchObject({ ambiguous: false });
  });

  test('ignores a command that was ours by its first attempt before a resend', () => {
    sent({ firstAttemptAt: 0, lastAttemptAt: 9_000, sentAt: 9_100 });

    expect(findSailReply()).toMatchObject({ ambiguous: false });
  });

  test('does not take the same text sent at another moment for an echo', () => {
    sent({ firstAttemptAt: -9_000, lastAttemptAt: -9_000, sentAt: 9_000 });

    expect(findSailReply()).toMatchObject({ ambiguous: true });
  });

  test('looks up the echo through the outbox time indexes', () => {
    findSailReply();

    const echo = queries.find(({ sql }): boolean =>
      sql.includes('from "outgoing_commands"'),
    );
    const plan = db.$client
      .query<{ detail: string }, never[]>(`EXPLAIN QUERY PLAN ${echo!.sql}`)
      .all(...(echo!.params as never[]))
      .map((row): string => row.detail);

    expect(plan).toEqual([
      'MULTI-INDEX OR',
      'INDEX 1',
      'SEARCH outgoing_commands USING INDEX outgoing_commands_sent_at_idx (sent_at>? AND sent_at<?)',
      'INDEX 2',
      'SEARCH outgoing_commands USING INDEX outgoing_commands_last_attempt_at_idx (last_attempt_at>? AND last_attempt_at<?)',
      'INDEX 3',
      'SEARCH outgoing_commands USING INDEX outgoing_commands_first_attempt_at_idx (first_attempt_at>? AND first_attempt_at<?)',
    ]);
  });
});
