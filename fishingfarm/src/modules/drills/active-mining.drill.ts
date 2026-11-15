import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import { CurrentLocation, GoodsCategory } from '../world/world.types.js';
import { createActiveTripDrill } from './active-trip/active-trip.drill.js';

// Two-hour trips to the mine; flint and worms are its regular goods.
export const activeMiningDrill = createActiveTripDrill({
  id: 'active-mining',
  name: 'Active mining',
  activity: ResourcesCommands.Dig,
  place: CurrentLocation.Mine,
  regular: GoodsCategory.Mine,
  tool: 'Shovel',
});
