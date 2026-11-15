import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { CurrentLocation, type PlayerWorld } from '../world/world.types.js';
import { command, StepKind, wait, type Step } from './drill.js';

// The drill's own rule for work that cannot wait for a landing. Asked only
// while the player is at sea.
export type Urgency = (world: PlayerWorld, now: Date) => boolean;

export type ShoreErrandOptions = {
  now: Date;
  urgent?: Urgency;
};

export type ShoreErrand = {
  // What the drill's loop returns.
  step: Step;
  // What the drill's claimsAvatar returns: true keeps the blocking drill
  // waiting, and lets this one bring the player back.
  claims: boolean;
};

// How long after a landing shore work keeps the blocking drill waiting. Past
// that the work still goes out first, but nothing holds the player ashore.
const HOLD_MINUTES = 3;
const HOLD_MS = HOLD_MINUTES * MILLISECONDS_PER_MINUTE;

// A trip to the mine or the meadow is a place of its own, so the shore alone
// already means the player is free.
const isAshore = (world: PlayerWorld): boolean =>
  world.location?.value === CurrentLocation.Shore;

const isAtSea = (world: PlayerWorld): boolean =>
  world.location?.value === CurrentLocation.Sea;

const holds = (world: PlayerWorld, now: Date): boolean =>
  world.location !== null &&
  now.getTime() - world.location.observedAt.getTime() < HOLD_MS;

// A return would walk out of a guild raid, and the game refuses one while a
// sea boss is up.
const fightIsOn = (world: PlayerWorld): boolean => {
  const { guildRaid, seaBoss } = world.shared;

  return (
    (guildRaid !== null && guildRaid.value.endedAt === null) ||
    (seaBoss !== null && seaBoss.value.endedAt === null)
  );
};

// Shore work for a background drill: pass the drill's next step through this.
// A step that is not a command passes as it is, so a drill that backs off
// after a miss lets the player go. A command goes out ashore, where the drill
// also claims the player. At sea it waits for the next landing, unless the
// drill calls it urgent: then the player is brought back first. Trips to the
// mine and the meadow are never cut short. A step the drill does not pass
// through here goes out wherever the player is.
export const shoreErrand = (
  world: PlayerWorld,
  step: Step,
  options: ShoreErrandOptions,
): ShoreErrand => {
  if (step.kind !== StepKind.Command) {
    return { step, claims: false };
  }

  if (isAshore(world)) {
    return { step, claims: holds(world, options.now) };
  }

  if (
    isAtSea(world) &&
    !fightIsOn(world) &&
    (options.urgent?.(world, options.now) ?? false)
  ) {
    return {
      step: command(
        FishingCommands.RETURN,
        `${step.reason}: back ashore first`,
      ),
      claims: true,
    };
  }

  return { step: wait(`${step.reason}: waiting for the shore`), claims: false };
};
