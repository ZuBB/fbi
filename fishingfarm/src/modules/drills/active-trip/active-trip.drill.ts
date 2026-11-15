import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  DrillKind,
  wait,
  type Drill,
  type Failure,
  type Step,
} from '../drill.js';
import { AFTER } from './results.js';
import {
  INITIAL_MEMORY,
  stageOf,
  withDefaults,
  type ActiveTripConfig,
  type ActiveTripMemory,
} from './stages.js';
import { loopStep } from './steps.js';

// A blocking drill that keeps the player away on two-hour trips, to the mine
// or the meadow, and sells what the trip mints while the player is still
// there. Before the loop: return ashore if at sea, and let a trip already
// under way finish. Each round then waits out the tool's rest, goes away for
// two hours and notes the inventory. While the player is away, the goods the
// trip mints are sold in three groups, each on its own clock: the goods of the
// player's extended prestige level every 11 minutes, the trip's own goods
// every 16, seeds every 31. The catalog says which group a good is in. Only
// what grew beyond the note is sold. Once the player is back, it casts once
// with `р`, and then each group gets one closing round: regular, seeds, then
// extended. Stopping cuts the trip short.
export const createActiveTripDrill = (
  trip: ActiveTripConfig,
): Drill<ActiveTripMemory> => ({
  id: trip.id,
  name: trip.name,
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,
  // TODO: `стоп` keeps only half of what the trip has minted. Sell it first,
  // once drills can run their own steps before the stop list; see
  // docs/sell-before-stop.plan.md.
  stop: [ResourcesCommands.Stop],

  loop: ({ world, memory, now }): Step =>
    world.location
      ? loopStep(trip, world, withDefaults(memory), now)
      : wait('Location not observed yet'),

  onResult: (memory, result, world): ActiveTripMemory | Failure => {
    const current = withDefaults(memory);

    return AFTER[stageOf(current)](trip, current, result, world);
  },
});
