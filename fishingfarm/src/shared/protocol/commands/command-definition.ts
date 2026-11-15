import type { CommandReplies } from './command-outcome.js';
import type { Commands } from './commands.js';

export type CommandExample = {
  // Words after the command's text, as a drill sends them.
  args: string[];
  // What the game does with them.
  note: string;
};

export interface CommandDefinition {
  id: Commands;
  text: string;
  aliases?: string[];
  cooldownSeconds: number;
  skipCommandSending?: boolean;
  // Moves or occupies the avatar; only startup and blocking drills may send it.
  body?: boolean;
  // Typed immediate replies. Without them the command settles once it is sent.
  replies?: CommandReplies;
  // The reply is a channel broadcast without an addressee, such as weather.
  broadcastReply?: boolean;
  replyTimeoutSeconds?: number;
  // The arguments the command takes, as the game has answered them.
  examples?: CommandExample[];
}
