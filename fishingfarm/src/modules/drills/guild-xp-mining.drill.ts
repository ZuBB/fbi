import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import { CurrentLocation } from '../world/world.types.js';
import { command, DrillKind, wait, type Drill } from './drill.js';

const LEGS = [
  ResourcesCommands.Gather,
  FishingCommands.FISHING,
  ResourcesCommands.Dig,
  FishingCommands.FISHING,
] as const;

export const guildXpMiningDrill: Drill<{ leg: number }> = {
  id: 'guild-xp-mining',
  name: 'Guild XP mining',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: { leg: 0 },

  loop: ({ world, memory, now }) => {
    if (world.occupation) {
      return wait(
        `Finishing ${world.occupation.kind}`,
        world.occupation.endsAt,
      );
    }

    if (!world.location) {
      return wait('Location not observed yet');
    }

    if (world.location.value === CurrentLocation.Sea) {
      return command(FishingCommands.RETURN, 'The cycle runs ashore');
    }

    const leg = LEGS[memory.leg];
    const readyAt = world.cooldowns.of(leg);

    if (readyAt > now) {
      return wait(`Waiting for ${leg}`, readyAt);
    }

    return command(leg, `Leg ${memory.leg + 1} of ${LEGS.length}`);
  },

  // The leg advances when gathering or digging starts; the world keeps
  // reporting the activity until the game says the player is back.
  onResult: (memory, result) => {
    if (!result.ok || result.command !== LEGS[memory.leg]) {
      return memory;
    }

    return { leg: (memory.leg + 1) % LEGS.length };
  },
};
