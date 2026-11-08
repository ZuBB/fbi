import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import {
  commands as socialCommands,
  SocialCommands,
} from '../../shared/protocol/commands/social.js';
import {
  CurrentLocation,
  type GuildRaid,
  type PlayerWorld,
} from '../world/world.types.js';
import {
  command,
  done,
  DrillKind,
  wait,
  type Drill,
  type DrillContext,
} from './drill.js';

// The guild raid on 🗿 Морський Голем, started by hand on each player that
// should take part. Every player sails out; the main player also summons the
// boss with 'рейд'. The fight starts two minutes later, and everyone attacks
// until the boss is beaten or gone, then comes back ashore. The run then
// completes and the blocking drill it replaced starts again.

export type SeaGolemMemory = {
  // Summons sent, so a refusal or a lost answer is not repeated for ever.
  summons: number;
  // The game refused the summons: not enough members, say.
  refused: boolean;
  // Attacks so far, which picks the next attack's text.
  attacks: number;
};

const ATTACK_TEXT = socialCommands[SocialCommands.ATTACK].text;
// Twitch drops a message identical to the account's previous one within 30 s,
// and an attack is ready again after 20 s. The game takes commands with or
// without '!', so alternating the two needs no filler. If it ever refuses
// '!атака', keep one text: the scheduler then puts a filler line between two
// identical attacks by itself.
const ATTACK_TEXTS = [ATTACK_TEXT, `!${ATTACK_TEXT}`];
// Two raids a day; a second ask covers a summons whose answer was lost.
const MAX_SUMMONS = 2;
// A player waits this long after its run starts for someone to summon the
// boss, then goes back ashore and finishes.
const SUMMONS_WAIT_MINUTES = 5;
const SUMMONS_WAIT_MS = SUMMONS_WAIT_MINUTES * MILLISECONDS_PER_MINUTE;
// The start broadcast came 11 ms after the announced time in the one raid on
// record. An attack before it is answered with a filtered "no boss" and times
// out, so wait for the broadcast, and attack without it only this late.
const START_GRACE_MS = 30_000;

const INITIAL_MEMORY: SeaGolemMemory = {
  summons: 0,
  refused: false,
  attacks: 0,
};

// A raid ahead or under way, whenever it was summoned.
const liveRaid = (world: PlayerWorld): GuildRaid | null => {
  const raid = world.shared.guildRaid?.value ?? null;

  return raid && raid.endedAt === null ? raid : null;
};

// The raid this run could have joined is over.
const raidOver = (world: PlayerWorld, startedAt: Date): boolean => {
  const endedAt = world.shared.guildRaid?.value.endedAt ?? null;

  return endedAt !== null && endedAt >= startedAt;
};

// Over, refused, or never summoned in time: only the way back is left.
const headingHome = ({
  world,
  memory,
  run,
  now,
}: DrillContext<SeaGolemMemory>): boolean => {
  const giveUpAt = new Date(run.startedAt.getTime() + SUMMONS_WAIT_MS);
  const noRaid = !liveRaid(world) && (memory.refused || now >= giveUpAt);

  return raidOver(world, run.startedAt) || noRaid;
};

const attackText = (memory: SeaGolemMemory): string =>
  ATTACK_TEXTS[memory.attacks % ATTACK_TEXTS.length] ?? ATTACK_TEXT;

export const seaGolemDrill: Drill<SeaGolemMemory> = {
  id: 'sea-golem',
  name: 'Sea golem',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,
  // Stopped by hand: back ashore, as aggressive fishing does.
  stop: [FishingCommands.RETURN],
  resumesReplaced: true,
  // HACK(sea-boss): the raid boss takes every 'атака' while both are up, so a
  // sea boss waits until this run has only the way back left.
  outranksClaims: (context: DrillContext<SeaGolemMemory>) =>
    !headingHome(context),

  // oxlint-disable-next-line complexity
  loop: (context: DrillContext<SeaGolemMemory>) => {
    const { world, memory, run, now } = context;
    const raid = liveRaid(world);
    const giveUpAt = new Date(run.startedAt.getTime() + SUMMONS_WAIT_MS);
    const atSea = world.location?.value === CurrentLocation.Sea;

    if (headingHome(context)) {
      const reason = raidOver(world, run.startedAt)
        ? 'Back ashore after the raid'
        : 'No raid came';

      return atSea ? command(FishingCommands.RETURN, reason) : done();
    }

    switch (world.location?.value) {
      case undefined:
        return wait('Location not observed yet');
      case CurrentLocation.Mine:
      case CurrentLocation.Meadow:
        return command(ResourcesCommands.Stop, 'Leave early for the raid');
      case CurrentLocation.Shore:
        return command(FishingCommands.SAIL, 'Sail out for the raid');
      default:
        break;
    }

    if (!raid) {
      return world.main && memory.summons < MAX_SUMMONS
        ? command(SocialCommands.RAID, 'Summon the raid boss')
        : wait('Waiting for the raid summons', giveUpAt);
    }

    const startedLate = new Date(raid.startsAt.getTime() + START_GRACE_MS);

    if (!raid.started && startedLate > now) {
      return wait(`${raid.boss} is on its way`, startedLate);
    }

    if (world.cooldowns.attack > now) {
      return wait('Attack cooldown', world.cooldowns.attack);
    }

    return command(
      { command: SocialCommands.ATTACK, text: attackText(memory) },
      `Attack ${raid.boss}`,
    );
  },

  onResult: (memory, result) => {
    if (result.command === SocialCommands.RAID) {
      return {
        ...memory,
        summons: memory.summons + 1,
        refused:
          memory.refused ||
          (!result.ok && result.outcome === CommandOutcome.NotEnoughMembers),
      };
    }

    if (result.command === SocialCommands.ATTACK) {
      return { ...memory, attacks: memory.attacks + 1 };
    }

    return memory;
  },
};
