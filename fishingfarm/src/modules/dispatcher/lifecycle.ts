import type { CommandSlot } from '../command-slot/command-slot.js';
import { DrillKind, DrillPhase, failure, isFailure } from '../drills/drill.js';
import {
  AUTO_STARTED_DRILLS,
  findDrill,
  STARTUP_DRILL,
  type AnyDrill,
} from '../drills/registry.js';
import type { RunStore } from './run-store.js';
import { RunStatus, type Run } from './run.types.js';

export type ControlOutcome =
  | { ok: true; runId?: string }
  | { ok: false; error: string };

export enum StartupState {
  Running = 'running',
  Completed = 'completed',
  Failed = 'failed',
}

const SUPERSEDED_REASON = 'Superseded by a new startup';
const REPLACED_REASON = 'Replaced before it started';
// Marks a run that another blocking drill took over, so it can be resumed.
const SWITCHED_REASON = 'Switched to another blocking drill';
// How far back to look for the run a completed drill replaced.
const RESUME_LOOKBACK_RUNS = 20;
const STARTUP_FAILED = 'Startup failed; restart the bot to try again';
const STARTUP_UNSTOPPABLE = 'The startup drill cannot be stopped';

const rejected = (error: string): ControlOutcome => ({ ok: false, error });

const isBlocking = (run: Run): boolean => run.kind === DrillKind.Blocking;

// A drill that takes options builds its first memory from them; any other
// takes none.
const firstMemory = (drill: AnyDrill, options: unknown): unknown => {
  if (drill.configure) {
    return drill.configure(options);
  }

  return options === undefined
    ? drill.initialMemory
    : failure(`${drill.name} takes no options`);
};

const occupiesBlockingSlot = (run: Run): boolean =>
  isBlocking(run) &&
  [RunStatus.Starting, RunStatus.Running, RunStatus.Stopping].includes(
    run.status,
  );

// Starting, stopping, switching, and finishing runs. Every rule that changes a
// run's status lives here.
export class Lifecycle {
  private autoStarted = false;

  constructor(
    private readonly store: RunStore,
    private readonly slot: CommandSlot,
    private readonly playerId: string,
    private readonly bootId: string,
  ) {}

  // Initial is recreated on every boot and inherits only what it declares.
  ensureStartup(now: Date): Run {
    const current = this.store.forBoot(
      this.playerId,
      STARTUP_DRILL.id,
      this.bootId,
    );

    if (current) {
      return current;
    }

    for (const run of this.store.active(this.playerId)) {
      if (run.kind === DrillKind.Startup) {
        this.store.save(
          { ...run, status: RunStatus.Failed, reason: SUPERSEDED_REASON },
          now,
        );
      }
    }

    const previous = this.store.previous(
      this.playerId,
      STARTUP_DRILL.id,
      this.bootId,
    );
    const memory =
      previous && STARTUP_DRILL.inherit
        ? STARTUP_DRILL.inherit(previous.memory)
        : STARTUP_DRILL.initialMemory;

    return this.store.create({
      playerId: this.playerId,
      drillId: STARTUP_DRILL.id,
      kind: DrillKind.Startup,
      status: RunStatus.Running,
      phase: DrillPhase.Loop,
      memory,
      bootId: this.bootId,
      now,
    });
  }

  startupRun(): Run | null {
    return this.store.forBoot(this.playerId, STARTUP_DRILL.id, this.bootId);
  }

  startupState(): StartupState {
    const run = this.startupRun();

    if (run?.status === RunStatus.Completed) {
      return StartupState.Completed;
    }

    return run?.status === RunStatus.Failed
      ? StartupState.Failed
      : StartupState.Running;
  }

  start(drillId: string, now: Date, options?: unknown): ControlOutcome {
    const drill = findDrill(drillId);
    const active = this.store.active(this.playerId);

    if (!drill || drill.kind === DrillKind.Startup) {
      return rejected(`Unknown drill: ${drillId}`);
    }

    if (!drill.implemented) {
      return rejected(`${drill.name} is not implemented`);
    }

    if (this.startupState() === StartupState.Failed) {
      return rejected(STARTUP_FAILED);
    }

    // A stopping run still owns its drill until its stop sequence ends.
    if (active.some((run): boolean => run.drillId === drillId)) {
      return rejected(`${drill.name} is already active`);
    }

    const memory = firstMemory(drill, options);

    if (isFailure(memory)) {
      return rejected(memory.reason);
    }

    return drill.kind === DrillKind.Blocking
      ? this.startBlocking(drill, active, now, memory)
      : {
          ok: true,
          runId: this.createRun(drill, RunStatus.Running, now, memory).id,
        };
  }

  // Once a boot, after Initial succeeds. One already active is left alone; one
  // stopped by hand stays stopped until the next boot.
  startAutomatic(now: Date): void {
    if (this.autoStarted || this.startupState() !== StartupState.Completed) {
      return;
    }

    this.autoStarted = true;

    for (const drill of AUTO_STARTED_DRILLS) {
      this.start(drill.id, now);
    }
  }

  stop(drillId: string, now: Date): ControlOutcome {
    const run = this.store
      .active(this.playerId)
      .find((candidate): boolean => candidate.drillId === drillId);

    if (!run) {
      return rejected(`No active run of ${drillId}`);
    }

    if (run.kind === DrillKind.Startup) {
      return rejected(STARTUP_UNSTOPPABLE);
    }

    this.beginStop(run, now);

    return { ok: true, runId: run.id };
  }

  // Applied on every step: finish empty sequences and promote a queued switch.
  apply(now: Date): void {
    this.finishStopSequences(now);
    this.promoteQueued(now);
    this.finishPreLoops(now);
  }

  // A loop that says it is done completes the run.
  complete(run: Run, now: Date): void {
    this.store.save({ ...run, status: RunStatus.Completed }, now);

    if (findDrill(run.drillId)?.resumesReplaced) {
      this.resumeReplaced(run, now);
    }
  }

  fail(run: Run, reason: string, now: Date): void {
    this.slot.withdraw(this.playerId, run.id, now);
    this.store.save({ ...run, status: RunStatus.Failed, reason }, now);
  }

  private finishStopSequences(now: Date): void {
    for (const run of this.store.active(this.playerId)) {
      const stopLength = findDrill(run.drillId)?.stop?.length ?? 0;

      if (run.status === RunStatus.Stopping && run.cursor >= stopLength) {
        this.store.save({ ...run, status: RunStatus.Stopped }, now);
      }
    }
  }

  // The replacement starts only after the previous blocking drill has stopped.
  private promoteQueued(now: Date): void {
    const active = this.store.active(this.playerId);
    const queued = active.find(
      (run): boolean => run.status === RunStatus.Queued,
    );

    if (queued && !active.some(occupiesBlockingSlot)) {
      this.store.save(
        {
          ...queued,
          status: RunStatus.Starting,
          phase: DrillPhase.PreLoop,
          startedAt: now,
        },
        now,
      );
    }
  }

  private finishPreLoops(now: Date): void {
    for (const run of this.store.active(this.playerId)) {
      const preLoopLength = findDrill(run.drillId)?.preLoop?.length ?? 0;

      if (run.status === RunStatus.Starting && run.cursor >= preLoopLength) {
        this.store.save(
          {
            ...run,
            status: RunStatus.Running,
            phase: DrillPhase.Loop,
            cursor: 0,
          },
          now,
        );
      }
    }
  }

  private startBlocking(
    drill: AnyDrill,
    active: Run[],
    now: Date,
    memory: unknown,
  ): ControlOutcome {
    const current = active.find(occupiesBlockingSlot);

    for (const run of active) {
      if (isBlocking(run) && run.status === RunStatus.Queued) {
        this.store.save(
          { ...run, status: RunStatus.Stopped, reason: REPLACED_REASON },
          now,
        );
      }
    }

    if (!current) {
      return {
        ok: true,
        runId: this.createRun(drill, RunStatus.Starting, now, memory).id,
      };
    }

    if (current.status !== RunStatus.Stopping) {
      this.beginStop(current, now, SWITCHED_REASON);
    }

    return {
      ok: true,
      runId: this.createRun(drill, RunStatus.Queued, now, memory).id,
    };
  }

  // The blocking run this one took over, unless it was already being stopped
  // by hand when the switch came.
  private resumeReplaced(run: Run, now: Date): void {
    const replaced = this.store
      .recent(this.playerId, RESUME_LOOKBACK_RUNS)
      .find(
        (candidate): boolean =>
          candidate.id !== run.id &&
          isBlocking(candidate) &&
          candidate.status === RunStatus.Stopped &&
          candidate.reason === SWITCHED_REASON &&
          candidate.endedAt !== null &&
          candidate.endedAt >= run.createdAt,
      );

    if (replaced) {
      this.start(replaced.drillId, now);
    }
  }

  private beginStop(run: Run, now: Date, reason: string | null = null): void {
    this.slot.withdraw(this.playerId, run.id, now);

    if (run.status === RunStatus.Queued || run.kind === DrillKind.Nonblocking) {
      this.store.save({ ...run, status: RunStatus.Stopped }, now);
      return;
    }

    if (run.status !== RunStatus.Stopping) {
      this.store.save(
        {
          ...run,
          status: RunStatus.Stopping,
          phase: DrillPhase.Stop,
          cursor: 0,
          retryAt: null,
          reason: reason ?? run.reason,
        },
        now,
      );
    }
  }

  private createRun(
    drill: AnyDrill,
    status: RunStatus,
    now: Date,
    memory: unknown,
  ): Run {
    return this.store.create({
      playerId: this.playerId,
      drillId: drill.id,
      kind: drill.kind,
      status,
      phase:
        status === RunStatus.Running ? DrillPhase.Loop : DrillPhase.PreLoop,
      memory,
      now,
    });
  }
}
