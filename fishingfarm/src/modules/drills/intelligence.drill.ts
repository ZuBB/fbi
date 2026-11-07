import { OthersCommands } from '../../shared/protocol/commands/others.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import type { Fact, TwoDayEvent } from '../world/world.types.js';
import { command, DrillContext, DrillKind, wait, type Drill } from './drill.js';

export type IntelligenceMemory = {
  // Event asks in a row that brought no event report back.
  eventMisses: number;
  // After a miss, the event is not asked again before this time.
  eventRetryAt: string | null;
};

const HOUR_MS = 3_600_000;
// Weather changes on the hour; asking 20 s later avoids the old forecast.
const WEATHER_OFFSET_MS = 20_000;
// The event changes every two days at 02:00. The remaining time is reported
// in whole minutes, so the computed end can be up to a minute early.
const TWO_DAY_EVENT_OFFSET_MS = 60_000;
// An answer that is already over or unreadable is asked again only this late.
const TWO_DAY_EVENT_RETRY_MS = 60_000;
// Each further miss doubles the wait, up to half an hour. The game repeats
// the event in chat every 30 minutes, so a longer wait would learn nothing new.
const TWO_DAY_EVENT_BACKOFF_FACTOR = 2;
const TWO_DAY_EVENT_MAX_BACKOFF_MS = 1_800_000;

const INITIAL_MEMORY: IntelligenceMemory = {
  eventMisses: 0,
  eventRetryAt: null,
};

// The first HH:00:20 after the last weather report.
const nextWeatherAt = (observedAt: Date | null): Date => {
  if (!observedAt) {
    return new Date(0);
  }

  const hourStart = Math.floor(observedAt.getTime() / HOUR_MS) * HOUR_MS;
  const slot = hourStart + WEATHER_OFFSET_MS;

  return new Date(slot > observedAt.getTime() ? slot : slot + HOUR_MS);
};

// A minute after the reported event ends, but never sooner than a minute
// after the last report, nor before the wait after a missed ask.
const nextEventAt = (
  event: Fact<TwoDayEvent | null> | null,
  memory: IntelligenceMemory,
): Date => {
  const backoffAt = memory.eventRetryAt ? Date.parse(memory.eventRetryAt) : 0;

  if (!event) {
    return new Date(backoffAt);
  }

  const endedAt =
    (event.value?.endsAt.getTime() ?? 0) + TWO_DAY_EVENT_OFFSET_MS;
  const retryAt = event.observedAt.getTime() + TWO_DAY_EVENT_RETRY_MS;

  return new Date(Math.max(endedAt, retryAt, backoffAt));
};

// Runs saved before the event backoff have empty memory.
const withDefaults = (memory: IntelligenceMemory): IntelligenceMemory => ({
  ...INITIAL_MEMORY,
  ...memory,
});

export const intelligenceDrill: Drill<IntelligenceMemory> = {
  id: 'intelligence',
  name: 'Intelligence',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,

  loop: (context: DrillContext<IntelligenceMemory>) => {
    const { world, now } = context;

    if (world.stale.buffs) {
      return command(ProfileCommands.BUFFS_ALL, 'Buffs changed');
    }

    // Weather and the event are shared by every player, so only main asks.
    if (!world.main) {
      return wait('Main player asks for weather and events');
    }

    const weatherAt = nextWeatherAt(world.shared.weather?.observedAt ?? null);

    if (weatherAt <= now) {
      return command(OthersCommands.WEATHER, 'Hourly weather');
    }

    const eventAt = nextEventAt(
      world.shared.twoDayEvent,
      withDefaults(context.memory),
    );

    if (eventAt <= now) {
      return command(OthersCommands.TWO_DAY_EVENT, 'Two-day event');
    }

    return eventAt < weatherAt
      ? wait('Next two-day event', eventAt)
      : wait('Next weather report', weatherAt);
  },

  // A reply the processor does not recognize times out like no reply at all,
  // and the world keeps the old, ended event; without a growing wait the
  // drill would ask again after every timeout.
  onResult: (memory, result, world) => {
    if (result.command !== OthersCommands.TWO_DAY_EVENT) {
      return memory;
    }

    if (result.ok) {
      return INITIAL_MEMORY;
    }

    const eventMisses = withDefaults(memory).eventMisses + 1;
    const backoffMs = Math.min(
      TWO_DAY_EVENT_RETRY_MS *
        TWO_DAY_EVENT_BACKOFF_FACTOR ** (eventMisses - 1),
      TWO_DAY_EVENT_MAX_BACKOFF_MS,
    );

    return {
      eventMisses,
      eventRetryAt: new Date(world.now.getTime() + backoffMs).toISOString(),
    };
  },
};
