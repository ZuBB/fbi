import type { AppDatabase } from '../../infra/db/index.js';
import type { Logger } from '../../shared/services/logger.js';
import type {
  CommandRequest,
  CommandResult,
} from '../command-slot/command-result.js';
import type {
  CommandSlot,
  SettledExecution,
} from '../command-slot/command-slot.js';
import { commandAllowed } from '../command-slot/preconditions.js';
import {
  DrillKind,
  DrillPhase,
  isFailure,
  StepKind,
  wait,
  type Step,
} from '../drills/drill.js';
import { findDrill, type AnyDrill } from '../drills/registry.js';
import { WorldReader } from '../world/read-player-world.js';
import type { PlayerWorld } from '../world/world.types.js';
import { Adoption } from './adoption.js';
import { arbitrationOrder } from './arbitration.js';
import { BuiltInRequests } from './built-in-requests.js';
import { Fallback } from './fallback.js';
import { Lifecycle, StartupState } from './lifecycle.js';
import {
  applyResult,
  DeliveryKind,
  nextStep,
  snapshotOf,
} from './run-steps.js';
import { RunStore } from './run-store.js';
import { RunStatus, type Run } from './run.types.js';

export type PlayerDispatcherOptions = {
  bootId: string;
  db: AppDatabase;
  defaultReplyTimeoutMs: number;
  logger: Logger;
  now: () => Date;
  paused: () => boolean;
  playerId: string;
  // The main player adopts the background drills on its first startup.
  isMain: boolean;
  slot: CommandSlot;
  // Nothing happens for this player before this time.
  startAt?: Date;
};

type IssuedRequest = CommandRequest & { phase?: DrillPhase };

const IMMEDIATE_TRANSACTION = 'immediate';

const earliest = (dates: Date[]): Date | null =>
  dates.reduce<Date | null>(
    (best, date): Date => (best && best <= date ? best : date),
    null,
  );

export class PlayerDispatcher {
  readonly lifecycle: Lifecycle;
  readonly runs: RunStore;
  private readonly world: WorldReader;
  private readonly adoption: Adoption;
  private readonly fallback: Fallback;
  private readonly builtIn: BuiltInRequests;

  constructor(private readonly options: PlayerDispatcherOptions) {
    this.runs = new RunStore(options.db);
    this.lifecycle = new Lifecycle(
      this.runs,
      options.slot,
      options.playerId,
      options.bootId,
    );
    this.world = new WorldReader(options.db);
    this.adoption = new Adoption(
      options.db,
      this.lifecycle,
      options.playerId,
      options.isMain,
    );
    this.fallback = new Fallback(
      options.db,
      this.lifecycle,
      this.runs,
      options.playerId,
    );
    this.builtIn = new BuiltInRequests(options.slot, options.playerId);
  }

  get playerId(): string {
    return this.options.playerId;
  }

  queueManualCommand(text: string): void {
    this.builtIn.queueManual(text);
  }

  // One synchronous transaction, so steps for a player never overlap. It takes
  // the write lock up front: a deferred one fails with SQLITE_BUSY_SNAPSHOT when
  // the twitch process writes between its first read and first write.
  step(): Date | null {
    const now = this.options.now();

    return this.options.db.transaction((): Date | null => this.stepAt(now), {
      behavior: IMMEDIATE_TRANSACTION,
    });
  }

  private stepAt(now: Date): Date | null {
    const { playerId, slot, startAt } = this.options;
    if (startAt && now < startAt) return startAt;
    const paused = this.options.paused();

    this.lifecycle.ensureStartup(now);

    const state = slot.settle(playerId, now, paused);

    if (state.settled) {
      this.deliver(state.settled, now);
    }

    // Before the lifecycle, so a fallback run enters its loop before it is
    // asked; a command asked in pre-loop would have its result dropped.
    this.fallback.apply(now);
    this.lifecycle.apply(now);

    if (this.lifecycle.startupState() === StartupState.Completed) {
      this.adoption.apply(now);
    }

    if (state.busy) {
      return state.deadline;
    }

    if (paused) {
      return null;
    }

    const world = this.world.read(playerId, now);

    const probesAllowed =
      this.lifecycle.startupState() === StartupState.Completed;

    if (
      this.builtIn.issue(world, now, {
        probesAllowed,
        timeoutMs: this.options.defaultReplyTimeoutMs,
      })
    ) {
      return null;
    }

    return this.askRuns(world, now);
  }

  private askRuns(world: PlayerWorld, now: Date): Date | null {
    const wakeTimes: Date[] = [];

    for (const run of arbitrationOrder(this.askable())) {
      const drill = findDrill(run.drillId);

      if (!drill) {
        this.lifecycle.fail(run, `Unknown drill: ${run.drillId}`, now);
        continue;
      }

      const step = this.allowed(run, nextStep(run, drill, world, now), world);

      this.record(run, step, now);

      if (step.kind === StepKind.Command) {
        const request: IssuedRequest = { ...step.request, phase: run.phase };

        this.options.slot.issue({
          playerId: this.options.playerId,
          runId: run.id,
          request,
          timeoutMs: drill.replyTimeoutMs ?? this.options.defaultReplyTimeoutMs,
          now,
        });

        return null;
      }

      if (step.kind === StepKind.Wait && step.until && step.until > now) {
        wakeTimes.push(step.until);
      }

      if (step.kind === StepKind.Done) {
        this.lifecycle.complete(this.runs.find(run.id) ?? run, now);
      }

      if (step.kind === StepKind.Fail) {
        this.lifecycle.fail(this.runs.find(run.id) ?? run, step.reason, now);
        this.options.logger.error(
          `Drill ${run.drillId} failed: ${step.reason}`,
        );
      }
    }

    return earliest(wakeTimes);
  }

  // Before startup completes only Initial is asked; a failed startup blocks all.
  private askable(): Run[] {
    const active = this.runs.active(this.options.playerId);
    const startup = this.lifecycle.startupState();

    if (startup !== StartupState.Completed) {
      return startup === StartupState.Running
        ? active.filter((run): boolean => run.kind === DrillKind.Startup)
        : [];
    }

    return active.filter((run): boolean => run.status !== RunStatus.Queued);
  }

  // A disallowed command is a wait; the drill is asked again on the next step.
  private allowed(run: Run, step: Step, world: PlayerWorld): Step {
    if (step.kind !== StepKind.Command) {
      return step;
    }

    return commandAllowed(run.kind, step.request.command, world)
      ? step
      : wait(`${step.reason}: not possible here yet`);
  }

  private record(run: Run, step: Step, now: Date): void {
    const snapshot = snapshotOf(step);

    if (JSON.stringify(snapshot) !== JSON.stringify(run.lastStep)) {
      this.runs.save(
        { ...(this.runs.find(run.id) ?? run), lastStep: snapshot },
        now,
      );
    }
  }

  private deliver(settled: SettledExecution, now: Date): void {
    const { result, runId } = settled;
    const run = runId ? this.runs.find(runId) : null;
    const drill = run ? findDrill(run.drillId) : null;

    this.options.slot.markDelivered(result.executionId);

    if (!run || !drill) {
      return;
    }

    const world = this.world.read(this.options.playerId, now);

    if (run.kind === DrillKind.Startup && run.status === RunStatus.Failed) {
      this.inheritLateStartupResult(run, drill, result, world, now);
      return;
    }

    if (
      ![RunStatus.Starting, RunStatus.Running, RunStatus.Stopping].includes(
        run.status,
      )
    ) {
      return;
    }

    const issuedIn = (result.request as IssuedRequest).phase ?? run.phase;
    const delivery = applyResult(run, drill, result, issuedIn, world, now);

    if (delivery.kind === DeliveryKind.Failed) {
      this.lifecycle.fail(delivery.run, delivery.reason, now);
      this.options.logger.error(
        `Drill ${run.drillId} failed: ${delivery.reason}`,
      );
      return;
    }

    this.runs.save(delivery.run, now);
  }

  // A probe sent before a restart can be answered after it. Its obligation
  // passes to this boot's startup run, which cannot have issued anything yet:
  // the slot was busy with that probe until now.
  private inheritLateStartupResult(
    previous: Run,
    drill: AnyDrill,
    result: CommandResult,
    world: PlayerWorld,
    now: Date,
  ): void {
    const current = this.lifecycle.startupRun();
    const memory = drill.onResult
      ? drill.onResult(previous.memory, result, world)
      : previous.memory;

    if (
      !current ||
      current.id === previous.id ||
      current.status !== RunStatus.Running ||
      !drill.inherit ||
      isFailure(memory)
    ) {
      return;
    }

    this.runs.save({ ...previous, memory }, now);
    this.runs.save({ ...current, memory: drill.inherit(memory) }, now);
  }
}
