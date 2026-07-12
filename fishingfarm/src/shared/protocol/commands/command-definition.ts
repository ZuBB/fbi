import type { Commands } from './commands.js';

export interface CommandDefinition {
  id: Commands;
  text: string;
  aliases?: string[];
  cooldownSeconds: number;
  skipCommandSending?: boolean;
}
