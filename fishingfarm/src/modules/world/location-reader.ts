import type { ObservationsRepository } from '../../infra/db/index.js';
import type { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { CurrentLocation } from '../../shared/protocol/current-location.js';
import {
  SHORE_POSITION,
  UNKNOWN_POSITION,
  WATER_POSITION,
  type PlayerWaterPosition,
} from '../../shared/protocol/player-water-position.js';
import {
  parseActivityMs,
  parseRemainingMs,
} from '../../shared/utils/game-durations.js';
import {
  LOCATION_EVIDENCE,
  LOCATION_TYPES,
  OCCUPATION_BY_LOCATION,
  OCCUPATION_EVIDENCE,
} from './evidence.js';
import { toFact } from './observed-fact.js';
import type { Fact, Occupation, OccupationState } from './world.types.js';

// Without a start or remaining-time message the default activity is five minutes.
const DEFAULT_ACTIVITY_MS = 300_000;
// How long past the expected end the world waits before calling it overdue.
const OVERDUE_GRACE_MS = 120_000;

export const readLocation = (
  observations: ObservationsRepository,
  playerId: string,
): Fact<CurrentLocation> | null => {
  const row = observations.latest(playerId, LOCATION_TYPES);
  const value = row?.type
    ? LOCATION_EVIDENCE.get(row.type as BotsMessageType)
    : undefined;

  if (!row || !value) {
    return null;
  }

  return toFact(row, value);
};

const latestTime = (
  observations: ObservationsRepository,
  playerId: string,
  types: BotsMessageType[],
): number | null => {
  const row = observations.latest(playerId, types);

  return row ? Date.parse(row.occurred_at) : null;
};

const estimateEnd = (
  observations: ObservationsRepository,
  playerId: string,
  kind: Occupation,
  arrivedAt: number,
  seenAt: number,
): number => {
  const evidence = OCCUPATION_EVIDENCE[kind];
  const estimates: number[] = [];
  const started = observations.latest(playerId, [evidence.started]);
  const alreadyBusy = observations.latest(playerId, [evidence.alreadyBusy]);

  if (started && Date.parse(started.occurred_at) >= arrivedAt) {
    const duration = parseActivityMs(started.text) ?? DEFAULT_ACTIVITY_MS;
    estimates.push(Date.parse(started.occurred_at) + duration);
  }

  if (alreadyBusy && Date.parse(alreadyBusy.occurred_at) >= arrivedAt) {
    const remaining = parseRemainingMs(alreadyBusy.text);

    if (remaining !== null) {
      estimates.push(Date.parse(alreadyBusy.occurred_at) + remaining);
    }
  }

  // Without a start or remaining time, assume a default stint from when the
  // player was last seen busy.
  return estimates.length > 0
    ? Math.max(...estimates)
    : seenAt + DEFAULT_ACTIVITY_MS;
};

// An activity lasts until return evidence arrives; elapsed time alone never ends it.
export const readOccupation = (
  observations: ObservationsRepository,
  playerId: string,
  location: Fact<CurrentLocation> | null,
  now: Date,
): OccupationState | null => {
  const kind = location ? OCCUPATION_BY_LOCATION.get(location.value) : null;

  if (!location || !kind) {
    return null;
  }

  const elsewhere = [...LOCATION_EVIDENCE]
    .filter(([, place]): boolean => place !== location.value)
    .map(([type]): BotsMessageType => type);
  const leftAt = latestTime(observations, playerId, elsewhere) ?? 0;
  const endsAt = estimateEnd(
    observations,
    playerId,
    kind,
    leftAt,
    location.observedAt.getTime(),
  );

  return {
    kind,
    endsAt: new Date(endsAt),
    overdue: now.getTime() > endsAt + OVERDUE_GRACE_MS,
  };
};

export const toWaterPosition = (
  location: Fact<CurrentLocation> | null,
): PlayerWaterPosition => {
  if (location?.value === CurrentLocation.Sea) {
    return WATER_POSITION;
  }

  return location?.value === CurrentLocation.Shore
    ? SHORE_POSITION
    : UNKNOWN_POSITION;
};
