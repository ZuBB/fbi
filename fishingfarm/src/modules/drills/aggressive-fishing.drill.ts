import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { CurrentLocation } from '../world/world.types.js';
import {
  command,
  DrillKind,
  wait,
  type Drill,
  type NoMemory,
} from './drill.js';

export const aggressiveFishingDrill: Drill<NoMemory> = {
  id: 'aggressive-fishing',
  name: 'Aggressive fishing',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: {},
  // Back ashore; the game only refuses it when the player is not at sea.
  stop: [FishingCommands.RETURN],

  loop: ({ world, now }) => {
    if (world.occupation) {
      return wait(
        `Finishing ${world.occupation.kind}`,
        world.occupation.endsAt,
      );
    }

    if (!world.location) {
      return wait('Location not observed yet');
    }

    if (world.location.value === CurrentLocation.Shore) {
      return command(FishingCommands.SAIL, 'Go fishing');
    }

    if (world.boat?.isFull) {
      return command(FishingCommands.RETURN, 'Sell the full boat');
    }

    if (world.cooldowns.fishing > now) {
      return wait('Rod cooldown', world.cooldowns.fishing);
    }

    return command(FishingCommands.FISHING, 'Fish');
  },
};
