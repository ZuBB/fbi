import type { Commands } from './commands.js';

export interface CommandDefinition {
  id: Commands;
  text: string;
  // group: CommandGroup;
  aliases?: string[];
  cooldownMs: number;
}
