import { BotsMessageType } from '../bots-message-type.js';
import type { CommandDefinition } from './command-definition.js';
import {
  accepted,
  CommandOutcome,
  refused,
  type CommandReplies,
} from './command-outcome.js';

// One expedition at a time per player. Nothing moves the player: an unseen
// teammate goes. Launching works only ashore; collecting works anywhere, the
// mine and the meadow included. The game data is in `../expeditions.ts`.
// Every expedition command goes out with '!', and a launch names the
// expedition in the letter case the game lists it: '!експедиція Руїни'.
// There is no list command: it would share its text with the launch, and a
// launch typed by hand could be taken for it.
export enum ExpeditionCommands {
  // Takes the expedition's argument: '!експедиція Руїни'. Without one the game
  // lists the open expeditions, or shows the one that is out.
  LAUNCH = 'expedition-launch',
  STATUS = 'expedition-status',
  COLLECT = 'expedition-collect',
}

const STATUS_REPLIES: CommandReplies = {
  [BotsMessageType.EXPEDITION_IN_PROGRESS]: accepted(CommandOutcome.Answered),
  [BotsMessageType.EXPEDITION_READY]: accepted(CommandOutcome.Answered),
  [BotsMessageType.EXPEDITION_LEVEL_REQUIRED]: refused(
    CommandOutcome.LevelTooLow,
  ),
};

export const commands: Record<ExpeditionCommands, CommandDefinition> = {
  [ExpeditionCommands.LAUNCH]: {
    id: ExpeditionCommands.LAUNCH,
    text: '!експедиція',
    cooldownSeconds: 0,
    replies: {
      [BotsMessageType.EXPEDITION_STARTED]: accepted(CommandOutcome.Started),
      [BotsMessageType.EXPEDITION_LIST]: accepted(CommandOutcome.Answered),
      [BotsMessageType.EXPEDITION_COOLDOWN]: refused(
        CommandOutcome.ExpeditionCooldown,
      ),
      [BotsMessageType.EXPEDITION_UNKNOWN]: refused(
        CommandOutcome.UnknownExpedition,
      ),
      [BotsMessageType.EXPEDITION_LEVEL_REQUIRED]: refused(
        CommandOutcome.LevelTooLow,
      ),
      // On a meadow trip, 2026-11-19: 'ти зараз зайнятий! 🗺️'.
      [BotsMessageType.EXPEDITION_BUSY]: refused(CommandOutcome.OnTrip),
      // Not seen yet: assumed to be the usual answers at sea and while one
      // expedition is still out.
      [BotsMessageType.ACTION_REQUIRES_SHORE]: refused(
        CommandOutcome.NotAtShore,
      ),
      [BotsMessageType.EXPEDITION_IN_PROGRESS]: refused(
        CommandOutcome.AlreadyBusy,
      ),
      [BotsMessageType.EXPEDITION_READY]: refused(CommandOutcome.AlreadyBusy),
    },
  },
  [ExpeditionCommands.STATUS]: {
    id: ExpeditionCommands.STATUS,
    text: '!експедиція статус',
    cooldownSeconds: 0,
    replies: {
      ...STATUS_REPLIES,
      [BotsMessageType.EXPEDITION_NONE]: accepted(CommandOutcome.Answered),
    },
  },
  [ExpeditionCommands.COLLECT]: {
    id: ExpeditionCommands.COLLECT,
    text: '!експедиція забрати',
    cooldownSeconds: 0,
    replies: {
      // Also when a full inventory voided the loot.
      [BotsMessageType.EXPEDITION_LOOT]: accepted(CommandOutcome.Collected),
      [BotsMessageType.EXPEDITION_NONE]: refused(CommandOutcome.NoExpedition),
      // Not seen yet: assumed to be the answer before the expedition is back.
      [BotsMessageType.EXPEDITION_IN_PROGRESS]: refused(CommandOutcome.NotBack),
    },
  },
};
