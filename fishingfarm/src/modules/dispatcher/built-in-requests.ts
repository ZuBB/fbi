import { commands } from '../../shared/protocol/commands/commands.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { OthersCommands } from '../../shared/protocol/commands/others.js';
import type { CommandSlot } from '../command-slot/command-slot.js';
import type { PlayerWorld } from '../world/world.types.js';

// While an activity is overdue, check at most this often whether it ended.
// Activities can last two hours, so frequent probes would only spam chat.
const PROBE_INTERVAL_MS = 600_000;
const COMMAND_PREFIX = /^!/u;
const WORD_SEPARATOR = /\s+/u;

const resolveManualCommand = (text: string): Commands => {
  const word = text.trim().replace(COMMAND_PREFIX, '').split(WORD_SEPARATOR)[0];
  const match = Object.values(commands).find(
    (definition): boolean =>
      definition.text.replace(COMMAND_PREFIX, '') === word ||
      (definition.aliases ?? []).includes(word ?? ''),
  );

  return match && match.id !== OthersCommands.MANUAL
    ? match.id
    : OthersCommands.MANUAL;
};

// Requests the dispatcher makes itself rather than on behalf of a drill. They
// take the same slot, so they never interleave with drill commands.
export class BuiltInRequests {
  private readonly manual: string[] = [];
  private lastProbeAtMs = 0;

  constructor(
    private readonly slot: CommandSlot,
    private readonly playerId: string,
  ) {}

  queueManual(text: string): void {
    this.manual.push(text.trim());
  }

  issue(
    world: PlayerWorld,
    now: Date,
    options: { probesAllowed: boolean; timeoutMs: number },
  ): boolean {
    const { timeoutMs } = options;
    const text = this.manual.shift();

    if (text) {
      this.slot.issue({
        playerId: this.playerId,
        runId: null,
        request: { command: resolveManualCommand(text), text },
        timeoutMs,
        now,
      });

      return true;
    }

    // Return evidence was missed, for example while the host slept, so the
    // player is most likely ashore already. Returning is refused there and in
    // the mine or meadow, and the refusal says where the player is; a sail
    // would leave the marina.
    if (
      options.probesAllowed &&
      world.occupation?.overdue &&
      now.getTime() - this.lastProbeAtMs >= PROBE_INTERVAL_MS
    ) {
      this.lastProbeAtMs = now.getTime();
      this.slot.issue({
        playerId: this.playerId,
        runId: null,
        request: { command: FishingCommands.RETURN },
        timeoutMs,
        now,
      });

      return true;
    }

    return false;
  }
}
