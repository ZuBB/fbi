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

export const bankingDrill: Drill<NoMemory> = {
  id: 'banking',
  name: 'Banking',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => done(),
};

export const expeditioningDrill: Drill<NoMemory> = {
  id: 'expeditioning',
  name: 'Expeditioning',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => fail('Expeditioning is not implemented'),
};
