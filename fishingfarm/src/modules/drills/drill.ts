import type { Commands } from '../../shared/protocol/commands/commands.js';
import type { DeliveryMode } from '../../shared/protocol/commands/delivery-mode.js';
import type {
  CommandRequest,
  CommandResult,
} from '../command-slot/command-result.js';
import type { PlayerWorld } from '../world/world.types.js';

export enum DrillKind {
  Startup = 'startup',
  Blocking = 'blocking',
  Nonblocking = 'nonblocking',
}

export enum DrillPhase {
  PreLoop = 'pre-loop',
  Loop = 'loop',
  Stop = 'stop',
}

export enum StepKind {
  Command = 'command',
  Wait = 'wait',
  Done = 'done',
  Fail = 'fail',
}

export type Step =
  | { kind: StepKind.Command; request: CommandRequest; reason: string }
  | { kind: StepKind.Wait; until?: Date; reason: string }
  | { kind: StepKind.Done }
  | { kind: StepKind.Fail; reason: string };

export type RunInfo = {
  id: string;
  startedAt: Date;
  phase: DrillPhase;
};

export type DrillContext<Memory> = {
  world: PlayerWorld;
  memory: Memory;
  run: RunInfo;
  now: Date;
};

export type Failure = { failed: true; reason: string };

export type NoMemory = Record<string, never>;

export type Drill<Memory> = {
  id: string;
  name: string;
  kind: DrillKind;
  implemented: boolean;
  initialMemory: Memory;
  // Blocking drills only; run once and in order by the dispatcher.
  preLoop?: Commands[];
  // Blocking drills only; run in order by the dispatcher when stopping,
  // wherever the player is.
  stop?: Commands[];
  // Blocking drills only: once a run completes, the blocking drill it
  // replaced starts again. One stopped by hand before stays stopped.
  resumesReplaced?: boolean;
  replyTimeoutMs?: number;
  // How every command of this drill is delivered unless a step overrides it.
  delivery?: DeliveryMode;
  // What a run recreated on startup keeps from the previous run of this drill.
  inherit?: (previous: Memory) => Memory;
  // Level-triggered: asked again after every change, so it must not assume
  // that its last command succeeded.
  loop: (context: DrillContext<Memory>) => Step;
  // HACK(sea-boss): lets a background drill take over the player for a while,
  // as a stand-in for a team-level "interrupt and resume" that does not exist
  // yet. While it returns true the dispatcher does not ask blocking runs, asks
  // this run before other background runs, and lets it move the avatar. The
  // blocking run never stops, so it simply carries on afterwards. A drill that
  // declares it is asked only while it claims. See "Sea boss (temporary)" in
  // docs/dispatcher-mode.md before adding a second.
  claimsAvatar?: (context: DrillContext<Memory>) => boolean;
  // HACK(sea-boss): blocking drills only. While it returns true, no background
  // drill may claim the avatar from this run; see claimsAvatar.
  outranksClaims?: (context: DrillContext<Memory>) => boolean;
  // Only results of commands this run issued. The world already includes the
  // reply, so a drill can keep what an answer reported.
  onResult?: (
    memory: Memory,
    result: CommandResult,
    world: PlayerWorld,
  ) => Memory | Failure;
};

export const command = (
  request: Commands | CommandRequest,
  reason: string,
): Step => ({
  kind: StepKind.Command,
  request: typeof request === 'string' ? { command: request } : request,
  reason,
});

export const wait = (reason: string, until?: Date): Step => ({
  kind: StepKind.Wait,
  reason,
  until,
});

export const done = (): Step => ({ kind: StepKind.Done });

export const fail = (reason: string): Step => ({ kind: StepKind.Fail, reason });

export const failure = (reason: string): Failure => ({ failed: true, reason });

export const isFailure = (value: unknown): value is Failure =>
  typeof value === 'object' &&
  value !== null &&
  (value as Partial<Failure>).failed === true;
