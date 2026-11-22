import { done, DrillKind, fail, type Drill, type NoMemory } from './drill.js';

// Placeholders, visible but not implemented: the dispatcher rejects starts, so
// they do not start by themselves after Initial either.
export const gardeningDrill: Drill<NoMemory> = {
  id: 'gardening',
  name: 'Gardening',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => done(),
};

// The two below will be shore work: each passes its next step through
// shoreErrand and claims the player with it, as Banking does, and supplies its
// own urgency rule. Their places in the claim order are already set in
// arbitration.ts.

// Buys the next piece of equipment once the player's level allows it. The
// shop works only ashore; the purchase can wait for a landing.
export const equipmentBumpDrill: Drill<NoMemory> = {
  id: 'equipment-bump',
  name: 'Equipment bump',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => fail('Equipment bump is not implemented'),
};

// Upgrades the boat once the level, fur and resources are there. The game
// refuses it at sea, and it will be urgent.
export const boatBumpDrill: Drill<NoMemory> = {
  id: 'boat-bump',
  name: 'Boat bump',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => fail('Boat bump is not implemented'),
};
