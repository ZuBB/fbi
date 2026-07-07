import { CommandDefinition } from './command-definition.js';

import { ResourcesCommands } from './resources.js';
import { OthersCommands } from './others.js';
import { FishingCommands } from './fishing.js';
import { SocialCommands } from './social.js';

import { commands as othersCommands } from './others.js';
import { commands as resourcesCommands } from './resources.js';
import { commands as fishingCommands } from './fishing.js';
import { commands as socialCommands } from './social.js';

export type Commands = ResourcesCommands | OthersCommands | FishingCommands | SocialCommands;

export const commands= {
  ...othersCommands,
  ...resourcesCommands,
  ...fishingCommands,
  ...socialCommands,
} satisfies Record<Commands, CommandDefinition>;