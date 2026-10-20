import { OthersCommands } from '../../shared/protocol/commands/others.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import type { Fact, TwoDayEvent } from '../world/world.types.js';
import {
  command,
  DrillContext,
  DrillKind,
  wait,
  type Drill,
  type NoMemory,
} from './drill.js';

const HOUR_MS = 3_600_000;
// Weather changes on the hour; asking 20 s later avoids the old forecast.
const WEATHER_OFFSET_MS = 20_000;
// The event changes every two days at 02:00. The remaining time is reported
// in whole minutes, so the computed end can be up to a minute early.
const TWO_DAY_EVENT_OFFSET_MS = 60_000;
// An answer that is already over or unreadable is asked again only this late.
const TWO_DAY_EVENT_RETRY_MS = 60_000;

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
// after the last report.
const nextEventAt = (event: Fact<TwoDayEvent | null> | null): Date => {
  if (!event) {
    return new Date(0);
  }

  const endedAt =
    (event.value?.endsAt.getTime() ?? 0) + TWO_DAY_EVENT_OFFSET_MS;
  const retryAt = event.observedAt.getTime() + TWO_DAY_EVENT_RETRY_MS;

  return new Date(Math.max(endedAt, retryAt));
};

export const intelligenceDrill: Drill<NoMemory> = {
  id: 'intelligence',
  name: 'Intelligence',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},

  loop: (context: DrillContext<NoMemory>) => {
    const { world, now } = context;

    if (world.stale.buffs) {
      return command(ProfileCommands.BUFFS_ALL, 'Buffs changed');
    }

    const weatherAt = nextWeatherAt(world.shared.weather?.observedAt ?? null);

    if (weatherAt <= now) {
      return command(OthersCommands.WEATHER, 'Hourly weather');
    }

    const eventAt = nextEventAt(world.shared.twoDayEvent);

    if (eventAt <= now) {
      return command(OthersCommands.TWO_DAY_EVENT, 'Two-day event');
    }

    return eventAt < weatherAt
      ? wait('Next two-day event', eventAt)
      : wait('Next weather report', weatherAt);
  },
};
