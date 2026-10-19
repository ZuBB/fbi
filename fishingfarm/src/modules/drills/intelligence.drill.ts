import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { OthersCommands } from '../../shared/protocol/commands/others.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import {
  command,
  DrillKind,
  wait,
  type Drill,
  type NoMemory,
} from './drill.js';

const HOUR_MS = 3_600_000;
// Weather changes on the hour; asking 20 s later avoids the old forecast.
const WEATHER_OFFSET_MS = 20_000;

// The first HH:00:20 after the last weather report.
const nextWeatherAt = (observedAt: Date | null): Date => {
  if (!observedAt) {
    return new Date(0);
  }

  const hourStart = Math.floor(observedAt.getTime() / HOUR_MS) * HOUR_MS;
  const slot = hourStart + WEATHER_OFFSET_MS;

  return new Date(slot > observedAt.getTime() ? slot : slot + HOUR_MS);
};

export const intelligenceDrill: Drill<NoMemory> = {
  id: 'intelligence',
  name: 'Intelligence',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},

  loop: ({ world, now }) => {
    if (world.stale.buffs) {
      return command(ProfileCommands.BUFFS_ALL, 'Buffs changed');
    }

    if (world.stale.boat) {
      return command(FishingCommands.BOAT_DETAILS, 'Boat changed');
    }

    const weatherAt = nextWeatherAt(world.shared.weather?.observedAt ?? null);

    if (weatherAt <= now) {
      return command(OthersCommands.WEATHER, 'Hourly weather');
    }

    return wait('Next weather report', weatherAt);
  },
};
