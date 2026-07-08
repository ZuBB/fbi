import type { Commands } from './commands.js';

export interface CommandDefinition {
  id: Commands;
  text: string;
  aliases?: string[];
  cooldownMs: number;
  skipCommandSending?: boolean;
}
