import { CurrentLocation, type PlayerPlace } from '../world/world.types.js';

type Located = Pick<PlayerPlace, 'location'>;

// Where the player is, for drills. Both are false while the place is unknown.
// A trip to the mine or the meadow is a place of its own, so the shore alone
// already means the player is free.
export const isAshore = (world: Located): boolean =>
  world.location?.value === CurrentLocation.Shore;

export const isAtSea = (world: Located): boolean =>
  world.location?.value === CurrentLocation.Sea;
