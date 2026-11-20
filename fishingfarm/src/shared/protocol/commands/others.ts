import { BotsMessageType } from '../bots-message-type.js';
import { CommandDefinition } from './command-definition.js';
import { accepted, CommandOutcome } from './command-outcome.js';

export enum OthersCommands {
  WEATHER = 'weather',
  TWO_DAY_EVENT = 'two-day-event',
  GUIDE = 'guide',
  // Sent during a game mute to test it: Twitch refuses it while the player
  // is muted. Each stage has its own text, so the two are told apart in chat
  // and never count as a repeat. The game's guide reply is filtered out of
  // the pipeline.
  MUTE_PROBE_START = 'mute-probe-start',
  MUTE_PROBE_END = 'mute-probe-end',
  // Text typed in the overlay that matches no registered command.
  MANUAL = 'manual',
}

export const commands: Record<OthersCommands, CommandDefinition> = {
  [OthersCommands.WEATHER]: {
    id: OthersCommands.WEATHER,
    text: '!погода',
    cooldownSeconds: 0,
    broadcastReply: true,
    replies: {
      [BotsMessageType.WEATHER]: accepted(CommandOutcome.Answered),
    },
  },
  [OthersCommands.TWO_DAY_EVENT]: {
    id: OthersCommands.TWO_DAY_EVENT,
    text: '!подія',
    cooldownSeconds: 0,
    broadcastReply: true,
    replies: {
      [BotsMessageType.TWO_DAY_EVENT]: accepted(CommandOutcome.Answered),
    },
  },
  [OthersCommands.GUIDE]: {
    id: OthersCommands.GUIDE,
    text: 'гайд',
    cooldownSeconds: 0,
  },
  [OthersCommands.MUTE_PROBE_START]: {
    id: OthersCommands.MUTE_PROBE_START,
    text: '!гайд test-at-start',
    cooldownSeconds: 0,
  },
  [OthersCommands.MUTE_PROBE_END]: {
    id: OthersCommands.MUTE_PROBE_END,
    text: '!гайд test-at-end',
    cooldownSeconds: 0,
  },
  [OthersCommands.MANUAL]: {
    id: OthersCommands.MANUAL,
    text: '',
    cooldownSeconds: 0,
  },
};
