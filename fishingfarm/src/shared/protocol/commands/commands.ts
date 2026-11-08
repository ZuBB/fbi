import { BankCommands } from './bank.js';
import { commands as bankCommands } from './bank.js';
import { CommandDefinition } from './command-definition.js';
import { DailiesCommands } from './dailies.js';
import { commands as dailiesCommands } from './dailies.js';
import { FarmingCommands } from './farming.js';
import { commands as farmingCommands } from './farming.js';
import { FillerCommands } from './filler.js';
import { commands as fillerCommands } from './filler.js';
import { FishingCommands } from './fishing.js';
import { commands as fishingCommands } from './fishing.js';
import { OthersCommands } from './others.js';
import { commands as othersCommands } from './others.js';
import { ProfileCommands } from './profile.js';
import { commands as profileCommands } from './profile.js';
import { ResourcesCommands } from './resources.js';
import { commands as resourcesCommands } from './resources.js';
import { SocialCommands } from './social.js';
import { commands as socialCommands } from './social.js';

export type Commands =
  | ResourcesCommands
  | OthersCommands
  | FishingCommands
  | SocialCommands
  | ProfileCommands
  | FarmingCommands
  | FillerCommands
  | DailiesCommands
  | BankCommands;

export const commands = {
  ...othersCommands,
  ...resourcesCommands,
  ...fishingCommands,
  ...socialCommands,
  ...profileCommands,
  ...farmingCommands,
  ...fillerCommands,
  ...dailiesCommands,
  ...bankCommands,
} satisfies Record<Commands, CommandDefinition>;
