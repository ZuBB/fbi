import {
  MILLISECONDS_PER_MINUTE,
  MILLISECONDS_PER_SECOND,
} from '../../shared/constants/time.js';
import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../shared/protocol/commands/social.js';
import {
  CurrentLocation,
  type Fact,
  type PlayerWorld,
  type SeaBoss,
} from '../world/world.types.js';
import {
  command,
  DrillKind,
  wait,
  type Drill,
  type DrillContext,
} from './drill.js';

// HACK(sea-boss): a quick stand-in until drills can ask a team layer to
// interrupt each other. It runs in the background on every player and waits
// most of the time. When a sea boss appears it claims the avatar, which keeps
// the blocking drill quiet (see Drill.claimsAvatar), and fights:
//   mine or meadow → стоп, shore → виплисти, sea → атака / !атака every 20 s.
// Once the boss is beaten or gone it brings the player back with повернутись
// and lets go, and the blocking drill carries on from what the world shows.
// Stopping this drill for a player keeps that player out of fights.

export type SeaBossMemory = {
  // The announcement of the boss this run went out for.
  joined: string | null;
  // Attacks so far, which picks the next attack's text.
  attacks: number;
  // No attack before this time, after the game said there was no boss.
  quietUntil: string | null;
};

const ATTACK_TEXT = socialCommands[SocialCommands.ATTACK].text;
// Twitch drops a message identical to the account's previous one within 30 s,
// and an attack is ready again after 20 s. The game takes commands with or
// without '!', so alternating the two needs no filler. If it ever refuses
// '!атака', keep one text: the scheduler then puts a filler line between two
// identical attacks by itself.
const ATTACK_TEXTS = [ATTACK_TEXT, `!${ATTACK_TEXT}`];
// After the boss is gone the player is brought back for this long at most.
// Nothing else moves the player meanwhile, so a later trip is never cut short.
const RETURN_WINDOW_MINUTES = 5;
const RETURN_WINDOW_MS = RETURN_WINDOW_MINUTES * MILLISECONDS_PER_MINUTE;
// "зараз немає боса!" once came mid-fight (2026-11-07, 5 min before the boss
// fled) and the next attack hit, so it does not end the fight. Waiting one
// attack cooldown after it keeps a lost "beaten" broadcast from turning into
// an attack every few seconds until the boss's time is up.
const NO_BOSS_WAIT_MS =
  socialCommands[SocialCommands.ATTACK].cooldownSeconds *
  MILLISECONDS_PER_SECOND;

const INITIAL_MEMORY: SeaBossMemory = {
  joined: null,
  attacks: 0,
  quietUntil: null,
};

const isUp = (boss: Fact<SeaBoss> | null): boss is Fact<SeaBoss> =>
  boss !== null && boss.value.endedAt === null;

// The run went out for the boss that just ended and the player is still at sea.
const needsReturn = (
  world: PlayerWorld,
  memory: SeaBossMemory,
  now: Date,
): boolean => {
  const boss = world.shared.seaBoss;
  const endedAt = boss?.value.endedAt ?? null;

  return (
    boss !== null &&
    endedAt !== null &&
    memory.joined === boss.messageId &&
    world.location?.value === CurrentLocation.Sea &&
    now.getTime() < endedAt.getTime() + RETURN_WINDOW_MS
  );
};

const attackText = (memory: SeaBossMemory): string =>
  ATTACK_TEXTS[memory.attacks % ATTACK_TEXTS.length] ?? ATTACK_TEXT;

export const seaBossDrill: Drill<SeaBossMemory> = {
  id: 'sea-boss',
  name: 'Sea boss',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,

  claimsAvatar: ({ world, memory, now }: DrillContext<SeaBossMemory>) =>
    isUp(world.shared.seaBoss) || needsReturn(world, memory, now),

  loop: ({ world, memory, now }: DrillContext<SeaBossMemory>) => {
    const boss = world.shared.seaBoss;

    if (!isUp(boss)) {
      return needsReturn(world, memory, now)
        ? command(FishingCommands.RETURN, 'Back ashore after the sea boss')
        : wait('No sea boss');
    }

    const name = boss.value.name;

    switch (world.location?.value) {
      case undefined:
        return wait('Location not observed yet');
      case CurrentLocation.Mine:
      case CurrentLocation.Meadow:
        return command(ResourcesCommands.Stop, `Leave early for ${name}`);
      case CurrentLocation.Shore:
        return command(FishingCommands.SAIL, `Sail out to ${name}`);
      default:
        break;
    }

    if (world.cooldowns.attack > now) {
      return wait('Attack cooldown', world.cooldowns.attack);
    }

    const quietUntil = memory.quietUntil ? new Date(memory.quietUntil) : null;

    if (quietUntil && quietUntil > now) {
      return wait('The game said there is no boss', quietUntil);
    }

    return command(
      { command: SocialCommands.ATTACK, text: attackText(memory) },
      `Attack ${name}`,
    );
  },

  onResult: (memory, result, world) => {
    const boss = world.shared.seaBoss;
    const returned = result.command === FishingCommands.RETURN;
    let joined = memory.joined;

    if (returned && result.ok) {
      joined = null;
    } else if (!returned && boss) {
      joined = boss.messageId;
    }

    if (result.command !== SocialCommands.ATTACK) {
      return { ...memory, joined };
    }

    const noBoss = !result.ok && result.outcome === CommandOutcome.NoBoss;

    return {
      joined,
      attacks: memory.attacks + 1,
      quietUntil: noBoss
        ? new Date(world.now.getTime() + NO_BOSS_WAIT_MS).toISOString()
        : null,
    };
  },
};
