// TEMPORARY: delete once every player is seeded, together with
// `fishCatchesSeeded`, the repository's seed methods and `fish-seed.ts`.
import { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import { FactName } from '../world/world.types.js';
import {
  command,
  done,
  DrillContext,
  DrillKind,
  failure,
  wait,
  type Drill,
  type NoMemory,
} from './drill.js';

// The aquarium parts carry no addressee, so players ask a minute apart and
// the processor can tell whose parts follow a summary.
const PLAYER_SLOT_MS = 60_000;

// Asks once per player for the achievements tier and the aquarium; the
// processor turns the two replies into the catch estimate.
export const fishSeedingDrill: Drill<NoMemory> = {
  id: 'fish-seeding',
  name: 'Fish seeding (temporary)',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},
  // Twitch drops some sends silently; a lost ask would end the run unseeded.
  delivery: DeliveryMode.Ensure,

  loop: (context: DrillContext<NoMemory>) => {
    const { world, run, now, playerIndex } = context;

    if (world.fishCatchesSeeded) {
      return done();
    }

    const slotAt = new Date(
      run.startedAt.getTime() + playerIndex * PLAYER_SLOT_MS,
    );

    if (now < slotAt) {
      return wait('Wait for this player’s aquarium slot', slotAt);
    }

    if (!world.observedSince(FactName.Achievements, run.startedAt)) {
      return command(ProfileCommands.ACHIEVEMENTS, 'Read the fishing tier');
    }

    if (!world.observedSince(FactName.Aquarium, run.startedAt)) {
      return command(ProfileCommands.AQUARIUM, 'List the kinds caught');
    }

    // Seeding happens when the last aquarium part is processed; an unseeded
    // player is asked again on the next run.
    return done();
  },

  onResult: (memory, result) =>
    result.ok ? memory : failure(`${result.command}: ${result.reason}`),
};
