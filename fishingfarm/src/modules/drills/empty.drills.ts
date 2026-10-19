import { done, DrillKind, fail, type Drill, type NoMemory } from './drill.js';

// Selectable placeholders: starting one completes it immediately.
export const gardeningDrill: Drill<NoMemory> = {
  id: 'gardening',
  name: 'Gardening',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},
  loop: () => done(),
};

export const bankingDrill: Drill<NoMemory> = {
  id: 'banking',
  name: 'Banking',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},
  loop: () => done(),
};

// Visible but not implemented; the dispatcher rejects starts and schedules.
export const expeditioningDrill: Drill<NoMemory> = {
  id: 'expeditioning',
  name: 'Expeditioning',
  kind: DrillKind.Nonblocking,
  implemented: false,
  initialMemory: {},
  loop: () => fail('Expeditioning is not implemented'),
};
