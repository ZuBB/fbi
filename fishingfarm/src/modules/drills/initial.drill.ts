import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import { CommandResult, ResultReason } from '../command-slot/command-result.js';
import { FactName } from '../world/world.types.js';
import {
  command,
  done,
  DrillContext,
  DrillKind,
  failure,
  type Drill,
} from './drill.js';
import { isAtSea } from './place.js';

type InitialMemory = { probed: boolean; mustReturn: boolean };

// Startup waits up to three minutes of unpaused time for each reply.
const INITIAL_REPLY_TIMEOUT_MS = 180_000;

const STARTUP_QUERIES = [
  // { fact: FactName.Buffs, command: ProfileCommands.BUFFS_ALL },
  { fact: FactName.Profile, command: ProfileCommands.PROFILE },
  { fact: FactName.Inventory, command: ResourcesCommands.Inventory },
];

const isAmbiguousAnswer = (result: CommandResult): boolean =>
  !result.ok &&
  result.reason === ResultReason.Ambiguous &&
  result.outcome !== null;

export const initialDrill: Drill<InitialMemory> = {
  id: 'initial',
  name: 'Initial',
  kind: DrillKind.Startup,
  implemented: true,
  initialMemory: { probed: false, mustReturn: false },
  replyTimeoutMs: INITIAL_REPLY_TIMEOUT_MS,
  // A lost probe would block the player until the next boot, so every
  // startup command is resent until Twitch confirms it.
  delivery: DeliveryMode.Ensure,

  // Only a departure that a probe caused obliges a return, even across restarts.
  inherit: (previousMemory: InitialMemory): InitialMemory => {
    const { mustReturn } = previousMemory;
    return { probed: false, mustReturn };
  },

  loop: (context: DrillContext<InitialMemory>) => {
    const { world, memory, run } = context;

    if (memory.mustReturn && isAtSea(world)) {
      return command(FishingCommands.RETURN, 'Undo the probe departure');
    }

    if (!memory.probed) {
      return command(FishingCommands.SAIL, 'Probe the current location');
    }

    const query = STARTUP_QUERIES.find(
      ({ fact }) => !world.observedSince(fact, run.startedAt),
    );

    if (query) {
      return command(query.command, `Refresh ${query.fact}`);
    }

    return done();
  },

  onResult: (memory: InitialMemory, result: CommandResult) => {
    // A command typed by hand nearby only blurs whose command the reply
    // answers. The reply still says what the game did, and startup merely
    // reads state, so it is no failure. Failing here would also forget a
    // departure the probe may have caused and leave the player at sea.
    const answered = result.ok || isAmbiguousAnswer(result);

    if (!answered) {
      return failure(`${result.command}: ${result.reason}`);
    }

    if (result.command === FishingCommands.SAIL) {
      return {
        probed: true,
        mustReturn: result.outcome === CommandOutcome.Departed,
      };
    }

    return { ...memory, mustReturn: false };
  },
};
