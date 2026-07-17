import { inventoryStateWriter } from './inventory-state.writer.js';
import type { StateWriter } from './_state-writer.interface.js';
import { weatherStateWriter } from './weather-state.writer.js';
import { playerBuffsStateWriter } from './player-buffs-state.writer.js';
import { twoDayEventStateWriter } from './two-day-event-state.writer.js';
import { profileStateWriter } from './player-profile-state.writer.js';
import { sourceBuffsStateWriter } from './source-buffs-state.writer.js';

export const STATE_WRITERS: StateWriter[] = [
  playerBuffsStateWriter,
  twoDayEventStateWriter,
  profileStateWriter,
  sourceBuffsStateWriter,
  weatherStateWriter,
  inventoryStateWriter,
];
