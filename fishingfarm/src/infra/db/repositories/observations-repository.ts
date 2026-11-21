import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  or,
  type SQL,
} from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import {
  observations,
  type ObservationKind,
  type ObservationRow,
} from '../schema.js';

export type NewObservation = {
  messageId: string;
  playerId: string | null;
  kind: ObservationKind;
  type: string | null;
  text: string;
  meaning: unknown;
  occurredAt: string;
  recordedAt: string;
};

const GAME_KIND = 'game';
const PLAYER_KIND = 'player';

const playerScope = (playerId: string | null | undefined): SQL | undefined => {
  if (playerId === undefined) {
    return undefined;
  }

  return playerId === null
    ? isNull(observations.player_id)
    : eq(observations.player_id, playerId);
};

export class ObservationsRepository {
  constructor(private readonly db: AppDatabase) {}

  record(observation: NewObservation): boolean {
    const result = this.db
      .insert(observations)
      .values({
        message_id: observation.messageId,
        player_id: observation.playerId,
        kind: observation.kind,
        type: observation.type,
        text: observation.text,
        meaning:
          observation.meaning === undefined || observation.meaning === null
            ? null
            : JSON.stringify(observation.meaning),
        occurred_at: observation.occurredAt,
        recorded_at: observation.recordedAt,
      })
      .onConflictDoNothing()
      .run();

    return result.changes > 0;
  }

  // Latest game evidence of the given types. `null` reads shared evidence,
  // which has no player, and `undefined` reads evidence for any player.
  latest(
    playerId: string | null | undefined,
    types: readonly string[],
  ): ObservationRow | null {
    return this.recent(playerId, types, 1)[0] ?? null;
  }

  // The newest game evidence of the given types, newest first; scoped like
  // latest().
  recent(
    playerId: string | null | undefined,
    types: readonly string[],
    limit: number,
  ): ObservationRow[] {
    if (types.length === 0) {
      return [];
    }

    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, GAME_KIND),
          playerScope(playerId),
          inArray(observations.type, [...types]),
        ),
      )
      .orderBy(desc(observations.occurred_at), desc(observations.recorded_at))
      .limit(limit)
      .all();
  }

  // Candidate replies recorded after a delivery attempt, oldest first.
  repliesSince(options: {
    playerId: string;
    includeShared: boolean;
    types: readonly string[];
    occurredAfter: string;
    recordedAfter: string;
  }): ObservationRow[] {
    if (options.types.length === 0) {
      return [];
    }

    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, GAME_KIND),
          options.includeShared
            ? or(
                eq(observations.player_id, options.playerId),
                isNull(observations.player_id),
              )
            : eq(observations.player_id, options.playerId),
          inArray(observations.type, [...options.types]),
          gte(observations.occurred_at, options.occurredAfter),
          gte(observations.recorded_at, options.recordedAfter),
        ),
      )
      .orderBy(asc(observations.occurred_at), asc(observations.recorded_at))
      .all();
  }

  // The latest of a player's game evidence of the given types that occurred
  // strictly before the given time.
  latestBefore(
    playerId: string,
    types: readonly string[],
    occurredBefore: string,
  ): ObservationRow | null {
    if (types.length === 0) {
      return null;
    }

    return (
      this.db
        .select()
        .from(observations)
        .where(
          and(
            eq(observations.kind, GAME_KIND),
            eq(observations.player_id, playerId),
            inArray(observations.type, [...types]),
            lt(observations.occurred_at, occurredBefore),
          ),
        )
        .orderBy(desc(observations.occurred_at), desc(observations.recorded_at))
        .get() ?? null
    );
  }

  // A player's game evidence that occurred strictly between the two times,
  // oldest first; only the given types when they are passed. Without an end
  // it runs to the newest.
  playerEvidenceBetween(options: {
    playerId: string;
    occurredAfter: string;
    occurredBefore?: string;
    types?: readonly string[];
  }): ObservationRow[] {
    const { occurredBefore, types } = options;

    if (types?.length === 0) {
      return [];
    }

    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, GAME_KIND),
          eq(observations.player_id, options.playerId),
          types ? inArray(observations.type, [...types]) : undefined,
          gt(observations.occurred_at, options.occurredAfter),
          occurredBefore === undefined
            ? undefined
            : lt(observations.occurred_at, occurredBefore),
        ),
      )
      .orderBy(asc(observations.occurred_at), asc(observations.recorded_at))
      .all();
  }

  // Shared game evidence of the given types that occurred strictly between the
  // two times, oldest first.
  sharedEvidenceBetween(
    types: readonly string[],
    occurredAfter: string,
    occurredBefore: string,
  ): ObservationRow[] {
    if (types.length === 0) {
      return [];
    }

    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, GAME_KIND),
          isNull(observations.player_id),
          inArray(observations.type, [...types]),
          gt(observations.occurred_at, occurredAfter),
          lt(observations.occurred_at, occurredBefore),
        ),
      )
      .orderBy(asc(observations.occurred_at), asc(observations.recorded_at))
      .all();
  }

  // Game evidence of the given types for any player and shared, oldest first.
  since(types: readonly string[], occurredAfter: string): ObservationRow[] {
    if (types.length === 0) {
      return [];
    }

    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, GAME_KIND),
          inArray(observations.type, [...types]),
          gte(observations.occurred_at, occurredAfter),
        ),
      )
      .orderBy(asc(observations.occurred_at), asc(observations.recorded_at))
      .all();
  }

  playerMessagesBetween(
    playerId: string,
    from: string,
    to: string,
  ): ObservationRow[] {
    return this.db
      .select()
      .from(observations)
      .where(
        and(
          eq(observations.kind, PLAYER_KIND),
          eq(observations.player_id, playerId),
          gte(observations.occurred_at, from),
          lt(observations.occurred_at, to),
        ),
      )
      .orderBy(asc(observations.occurred_at))
      .all();
  }

  pruneRecordedBefore(cutoff: string): number {
    return this.db
      .delete(observations)
      .where(lt(observations.recorded_at, cutoff))
      .run().changes;
  }
}
