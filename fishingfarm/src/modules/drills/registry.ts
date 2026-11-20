import { activeGatheringDrill } from './active-gathering.drill.js';
import { activeMiningDrill } from './active-mining.drill.js';
import { aggressiveFishingDrill } from './aggressive-fishing.drill.js';
import { bankingDrill } from './banking.drill.js';
import { dailiesDrill } from './dailies/dailies.drill.js';
import { DrillKind, type Drill } from './drill.js';
import {
  boatBumpDrill,
  equipmentBumpDrill,
  gardeningDrill,
} from './empty.drills.js';
import { expeditioningDrill } from './expeditioning/expeditioning.drill.js';
import { guildXpMiningDrill } from './guild-xp-mining.drill.js';
import { initialDrill } from './initial.drill.js';
import { intelligenceDrill } from './intelligence.drill.js';
import { scoutingDrill } from './scouting/scouting.drill.js';
import { seaBossDrill } from './sea-boss.drill.js';
import { seaGolemDrill } from './sea-golem.drill.js';

export type AnyDrill = Drill<unknown>;

export const DRILLS: readonly AnyDrill[] = [
  initialDrill,
  aggressiveFishingDrill,
  guildXpMiningDrill,
  activeMiningDrill,
  activeGatheringDrill,
  seaGolemDrill,
  scoutingDrill,
  intelligenceDrill,
  dailiesDrill,
  seaBossDrill,
  gardeningDrill,
  bankingDrill,
  expeditioningDrill,
  equipmentBumpDrill,
  boatBumpDrill,
] as AnyDrill[];

const BY_ID = new Map(
  DRILLS.map((drill): [string, AnyDrill] => [drill.id, drill]),
);

export const findDrill = (id: string): AnyDrill | null => BY_ID.get(id) ?? null;

export const STARTUP_DRILL: AnyDrill = initialDrill as AnyDrill;

// Every implemented background drill starts by itself once Initial succeeds,
// unless it takes start options; blocking drills are only ever started by hand.
export const AUTO_STARTED_DRILLS: readonly AnyDrill[] = DRILLS.filter(
  (drill): boolean =>
    drill.kind === DrillKind.Nonblocking &&
    drill.implemented &&
    drill.configure === undefined,
);
