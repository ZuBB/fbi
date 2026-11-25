import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import { ExpeditionCommands } from '../../../shared/protocol/commands/expedition.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import {
  ResultReason,
  type CommandResult,
} from '../../command-slot/command-result.js';
import type { Fact, PlayerWorld } from '../../world/world.types.js';
import { failure, type Failure } from '../drill.js';
import { isHaulGood } from './goods.js';
import {
  answered,
  missed,
  offeredOf,
  type ExpeditioningMemory,
} from './memory.js';

type Memory = ExpeditioningMemory;

const WORD_SEPARATOR = ' ';
// Refusals the drill cannot get past.
const FATAL: ReadonlyMap<CommandOutcome, string> = new Map([
  [CommandOutcome.UnknownExpedition, 'The game does not know the expedition'],
  [CommandOutcome.LevelTooLow, 'The game says the level is too low'],
]);

// Whether the world read the command's reply as this fact.
const readAs = (result: CommandResult, fact: Fact<unknown> | null): boolean =>
  result.outcome !== null &&
  result.messageId !== undefined &&
  fact?.messageId === result.messageId;

const sentText = (result: CommandResult): string =>
  [result.command, ...(result.request.args ?? [])].join(WORD_SEPARATOR);

// A launch that started, a cooldown, or one already out is news the world
// now holds. Anything else may still have launched one, so the status is
// asked before the next try.
const afterLaunch = (
  memory: Memory,
  result: CommandResult,
  world: PlayerWorld,
): Memory => {
  const expedition = world.expedition;
  const cooldownUntil = expedition?.value.cooldownUntil ?? null;

  if (result.outcome === CommandOutcome.Started && readAs(result, expedition)) {
    return { ...answered(memory), launchUnsure: false };
  }

  if (
    (result.outcome === CommandOutcome.ExpeditionCooldown &&
      cooldownUntil !== null &&
      cooldownUntil > world.now) ||
    (result.outcome === CommandOutcome.AlreadyBusy &&
      readAs(result, expedition))
  ) {
    return { ...answered(memory), launchUnsure: false };
  }

  return {
    ...missed(memory, sentText(result), world.now),
    launchUnsure: true,
  };
};

// A harvest the full inventory voided is counted, to be shown in every wait.
const afterCollect = (
  memory: Memory,
  result: CommandResult,
  world: PlayerWorld,
): Memory => {
  const expedition = world.expedition;

  if (!readAs(result, expedition)) {
    return missed(memory, sentText(result), world.now);
  }

  if (result.outcome !== CommandOutcome.Collected) {
    return answered(memory);
  }

  return {
    ...answered(memory),
    voided: memory.voided + (expedition?.value.voided ? 1 : 0),
  };
};

// A good of the latest harvest is offered once per harvest, whatever the
// market says; null for any other good.
const haulOffered = (
  memory: Memory,
  name: string,
  world: PlayerWorld,
): Memory | null => {
  const haul = world.expedition?.value ?? null;

  if (!haul?.collectedAt || !isHaulGood(haul.loot, name)) {
    return null;
  }

  const at = haul.collectedAt.toISOString();

  return { ...memory, haul: { at, offered: [...offeredOf(memory, at), name] } };
};

// Any answer means the inventory is read again before the next decision. A
// good the market refused is never offered again; one the player turned out
// not to hold is treated the same, since the inventory misread it. Goods of
// the latest harvest are offered once instead.
const afterSale = (
  memory: Memory,
  result: CommandResult,
  world: PlayerWorld,
): Memory => {
  const [name] = result.request.args ?? [];

  if (name === undefined) {
    return result.ok
      ? { ...answered(memory), recount: true }
      : { ...missed(memory, sentText(result), world.now), recount: true };
  }

  if (!result.ok && result.reason !== ResultReason.Refused) {
    return { ...missed(memory, sentText(result), world.now), recount: true };
  }

  const next: Memory = { ...answered(memory), recount: true };

  return (
    haulOffered(next, name, world) ??
    (result.ok
      ? next
      : { ...next, refusedSales: [...memory.refusedSales, name] })
  );
};

// A level bought counts, and the goods it spent call for a fresh read of the
// room. A reply about a level not ahead of the player is a miss, so a reply
// the drill cannot use is not asked for again at once.
const afterLevel = (
  memory: Memory,
  result: CommandResult,
  world: PlayerWorld,
): Memory => {
  const reply = world.levelGoods;
  const level = world.profile?.value.level ?? null;

  if (result.outcome === CommandOutcome.LevelledUp) {
    return { ...answered(memory), recount: true };
  }

  return readAs(result, reply) &&
    reply !== null &&
    level !== null &&
    reply.value.level > level
    ? answered(memory)
    : missed(memory, sentText(result), world.now);
};

// The fact each question is asked for.
const askedFact = (
  result: CommandResult,
  world: PlayerWorld,
): Fact<unknown> | null => {
  switch (result.command) {
    case ProfileCommands.PROFILE:
      return world.profile;
    case ResourcesCommands.Inventory:
      return world.inventorySpace;
    default:
      return world.expedition;
  }
};

// A read inventory settles a recount, a read status an unsure launch.
const settledBy = (memory: Memory, result: CommandResult): Memory => {
  switch (result.command) {
    case ResourcesCommands.Inventory:
      return { ...memory, recount: false };
    case ExpeditionCommands.STATUS:
      return { ...memory, launchUnsure: false };
    default:
      return memory;
  }
};

// Modelled on Banking: an answer only counts once the world has read it, so
// an answer it cannot read, or none at all, backs off instead of asking again
// at once. Only shore returns are left alone.
export const afterResult = (
  memory: Memory,
  result: CommandResult,
  world: PlayerWorld,
): Memory | Failure => {
  const fatal = result.outcome ? FATAL.get(result.outcome) : undefined;

  if (result.command === FishingCommands.RETURN) {
    return memory;
  }

  if (fatal && !result.ok) {
    return failure(`${fatal}: ${sentText(result)}`);
  }

  switch (result.command) {
    case ExpeditionCommands.LAUNCH:
      return afterLaunch(memory, result, world);
    case ExpeditionCommands.COLLECT:
      return afterCollect(memory, result, world);
    case ResourcesCommands.Sell:
      return afterSale(memory, result, world);
    case ProfileCommands.LEVEL:
      return afterLevel(memory, result, world);
    default:
      return readAs(result, askedFact(result, world))
        ? settledBy(answered(memory), result)
        : missed(memory, sentText(result), world.now);
  }
};
