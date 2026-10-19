import { aggressiveFishingDrill } from './aggressive-fishing.drill.js';
import type { Drill } from './drill.js';
import { initialDrill } from './initial.drill.js';
import { intelligenceDrill } from './intelligence.drill.js';
import { scoutingDrill } from './scouting/scouting.drill.js';

export type AnyDrill = Drill<unknown>;

export const DRILLS: readonly AnyDrill[] = [
  initialDrill,
  aggressiveFishingDrill,
  scoutingDrill,
  intelligenceDrill,
] as AnyDrill[];

const BY_ID = new Map(
  DRILLS.map((drill): [string, AnyDrill] => [drill.id, drill]),
);

export const findDrill = (id: string): AnyDrill | null => BY_ID.get(id) ?? null;

export const STARTUP_DRILL: AnyDrill = initialDrill as AnyDrill;
