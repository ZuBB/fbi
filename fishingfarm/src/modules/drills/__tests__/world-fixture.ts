import type { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import type { CommandResult } from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  DailyTask,
  type Cooldowns,
  type Fact,
  type PlayerWorld,
} from '../../world/world.types.js';
import { DrillPhase, StepKind, type Drill, type Step } from '../drill.js';

export const NOW = new Date('2026-10-19T10:30:00.000Z');
export const READY = new Date(0);
export const later = (seconds: number): Date =>
  new Date(NOW.getTime() + seconds * 1_000);

export const at = (value: CurrentLocation): Fact<CurrentLocation> => ({
  value,
  observedAt: NOW,
  messageId: 'location',
});

export const cooldowns = (values: Partial<Cooldowns> = {}): Cooldowns => {
  const resolved = {
    fishing: READY,
    scout: READY,
    gather: READY,
    dig: READY,
    attack: READY,
    ...values,
  };
  const byCommand = new Map<Commands, Date>([
    [FishingCommands.FISHING, resolved.fishing],
    [SocialCommands.SCOUT, resolved.scout],
    [ResourcesCommands.Gather, resolved.gather],
    [ResourcesCommands.Dig, resolved.dig],
    [SocialCommands.ATTACK, resolved.attack],
  ]);

  return {
    ...resolved,
    of: (command: Commands): Date => byCommand.get(command) ?? READY,
  };
};

export const world = (overrides: Partial<PlayerWorld> = {}): PlayerWorld => ({
  player: 'p1',
  main: false,
  now: NOW,
  location: at(CurrentLocation.Sea),
  occupation: null,
  boat: { load: 0, capacity: 110, isFull: false },
  cooldowns: cooldowns(),
  scoutCandidate: null,
  activeSpot: { kind: 'none', buffs: [] },
  locationCooldownCap: 80,
  profile: null,
  inventory: null,
  inventorySpace: null,
  haul: null,
  expedition: null,
  levelGoods: null,
  stale: { buffs: false, profile: false },
  dailies: {
    doneAt: {
      [DailyTask.Bonus]: null,
      [DailyTask.Wish]: null,
      [DailyTask.Quest]: null,
    },
    questOffers: [],
  },
  bank: { deposit: null, reopensAt: null, balance: null },
  shared: {
    weather: { value: null, observedAt: NOW, messageId: 'weather' },
    twoDayEvent: {
      value: { name: 'Штиль', endsAt: new Date('2026-10-20T23:00:00.000Z') },
      observedAt: NOW,
      messageId: 'event',
    },
    guildRaid: null,
    seaBoss: null,
  },
  observedSince: (): boolean => true,
  ...overrides,
});

export const ask = <Memory>(
  drill: Drill<Memory>,
  input: { world?: PlayerWorld; memory?: Memory; startedAt?: Date } = {},
): Step =>
  drill.loop({
    world: input.world ?? world(),
    memory: input.memory ?? drill.initialMemory,
    run: {
      id: 'run',
      startedAt: input.startedAt ?? NOW,
      phase: DrillPhase.Loop,
    },
    now: NOW,
  });

export const commandOf = (step: Step): string | null =>
  step.kind === StepKind.Command ? step.request.command : null;

export const ok = (
  command: Commands,
  outcome: CommandOutcome,
): CommandResult => ({
  ok: true,
  executionId: 'execution',
  command,
  request: { command },
  outcome,
});
