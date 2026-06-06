import { inventoryStateWriter } from './inventory-state.writer.js';
import type { StateWriter } from './_state-writer.interface.js';
import { weatherStateWriter } from './weather-state.writer.js';

export const STATE_WRITERS: StateWriter[] = [
  weatherStateWriter,
  inventoryStateWriter,
];
