import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import { CurrentLocation, GoodsCategory } from '../world/world.types.js';
import { createActiveTripDrill } from './active-trip/active-trip.drill.js';

// Two-hour trips to the meadow; herbs, mushrooms and berries are its regular
// goods.
export const activeGatheringDrill = createActiveTripDrill({
  id: 'active-gathering',
  name: 'Active gathering',
  activity: ResourcesCommands.Gather,
  place: CurrentLocation.Meadow,
  regular: GoodsCategory.Meadow,
  tool: 'Sickle',
});
