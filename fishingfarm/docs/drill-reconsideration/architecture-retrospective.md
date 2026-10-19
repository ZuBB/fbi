# Drills: architecture approaches and implementation history

Status: retrospective for a fresh design review, 2026-10-04. This describes the
archived experiment, not the architecture the next implementation must adopt.
See [functional requirements](functional-requirements.md) for intended behavior
and [architecture drivers](architecture-drivers.md) for the owner's direction.

## Where the work is preserved

- Baseline application commit: `07ab4eb` on `main`.
- Archive branch: `archive/drills-experiment-2026-10-04`.
- Implementation snapshot: `89ef411d5e53094b2fe23d9c460d3a670cad1726`.
- The snapshot includes every changed and untracked nonignored file in the checkout,
  including readability rules, addon work, tests, and the pre-existing maintenance
  plan files. Ignored databases, credentials, dependencies, and runtime artifacts
  were not added to Git.
- The two reconsideration documents also remain on `main` in a documentation-only
  commit. Application code on `main` returns to the baseline.

Code paths below refer to the archive branch. They may not exist in the clean
checkout. Inspect them without changing branches using, for example:

```sh
git show archive/drills-experiment-2026-10-04:fishingfarm/src/modules/drills/definitions/initial/initial-drill.ts
```

## Existing system and the original motivation

The backend has separate bot and Twitch runtimes. The bot parses messages,
persists game state, and decides work. Twitch owns authentication, connection,
and outgoing delivery. They share SQLite; Redis/BullMQ carries incoming jobs.
The browser extension observes chat and provides controls.

Before drills, automation was spread among startup routines, the decider,
processor effects, response-aware schedules, and the message scheduler. Fishing,
scouting, information refresh, and temporary resource-cycle behavior did not share
a single user-selectable lifecycle.

The drill proposal tried to make these behaviors selectable and resumable while
keeping transport safety and emergency handling shared. Classes and events are not
inherently incompatible: a class can describe behavior that advances in response
to typed events. The unresolved issue was how to make that behavior simple while
preserving durable delivery and recovery.

## Approach 1: durable coordinator and typed action sequences

The first broad implementation separated definitions, saved runs, and schedules.
A coordinator owned startup, active drills, switching, default backgrounds,
fallback, scheduled starts, limits, and readiness. Runs stored statuses, phases,
steps, loop iterations, waiting reasons, and JSON progress.

Blocking behavior used pre-loop/loop/stop action sequences with shared executors.
Nonblocking behavior had direct cancellation. Outgoing commands and scheduled
actions gained drill-run and phase ownership so stopping could cancel normal work
without removing required stop work. Occurrence identities distinguished repeated
steps across phases and loop iterations.

Relevant archived areas:

- `fishingfarm/src/modules/drills/coordination/`: lifecycle, controls, conditions,
  schedules, and coordinator.
- `.../drills/execution/`: action delivery, phase execution, repetitions, and
  sender eligibility.
- `.../drills/persistence/` and `.../drills/state/`: saved progress, cancellation,
  legacy adoption, and evidence/reconciliation helpers.
- `fisherman/src/content/overlay/DrillPanel.tsx`: addon controls; protocol shapes
  were updated in both backend and extension.

The coordinator class inherited through scheduling, control, and lifecycle
classes. Definitions received the scheduler and mutable saved run. They could
query persistence and update progress while executing. Processed envelopes were
stored for deduplication and response lookup, and a polling tick advanced work.

The initial event connection was a callback stored on `MessageScheduler`.
Processor effects called it after persistence. The sender also gained drill
eligibility checks, including readiness, run status/phase, and relocation checks.
This reused existing infrastructure but made the scheduler a connection point
between transport, observations, and drill behavior.

### What this achieved and what felt wrong

It covered a broad functional surface and preserved existing automation behaviors.
However, understanding a drill required following mutable run state, scheduler
state, stored events, phase execution, and reconciliation helpers. Some apparent
business steps were intertwined with queue mechanics. The user did not find the
result simple or easy to read, especially the first step of InitialDrill.

## Approach 2: classes, ownership of metadata, and clearer layout

Definitions were organized as classes with startup, blocking, and nonblocking
contracts. IDs moved beside the classes rather than living in an independently
maintained union. A registry collected definitions and validated incoming IDs.

The agreed ID pattern became:

```ts
export const InitialDrillId = 'initial';

export class InitialDrill {
  readonly id = InitialDrillId;
  readonly name = 'Initial';
}
```

ID identifies persisted behavior; name is its human-facing label. The intermediate
pattern with both static and instance IDs was rejected as unnecessary duplication.
Guild points mining was renamed consistently to Guild XP mining, including its ID,
class/file naming, and saved references.

Reusable lifecycle and location values became enums. Payloads with different
shapes remained discriminated unions. Shared location types were separated from
drill-only types. The final location enum had four values; missing evidence was
nullable and unsupported values raised an error.

Code was grouped by subject: concrete definitions, coordination, execution,
persistence, and state. Drill-specific helpers stayed beside their definition.
`AGENTS.md` gained explicit readability expectations: braces by default, blank lines
between logical blocks and control flow, one action per statement, and no arbitrary
helper extraction merely to satisfy line-count limits.

These changes improved naming and organization. They did not, by themselves,
separate business decisions from infrastructure.

## Approach 3: a dedicated persisted startup location probe

The location step was made explicit: sail on every startup, interpret the reply,
and return only if the probe actually caused departure from shore. Initial could
continue its information queries only after that step completed.

Its first implementation persisted a probe stage, occurrence key, return-required
flag, sail/return waits, accepted response details, event cursor, and wait clocks.
`InitialDrill.execute(scheduler, run)` called probe and query helpers. Those helpers
queued work, inspected delivery rows, scanned stored responses, advanced clocks,
and mutated progress. A separate startup recovery helper adopted old movement.

The key complexity was not the logical sequence itself. The business decision was
small, but the code also carried command correlation, timeouts, replay, restoration,
and startup ownership transfer. Several fields described overlapping progress:
run step, probe stage, command references, and return-required state.

The discussion then shifted to returning parsed results to the owning drill so
its next-step decision did not need to rediscover those results from stored chat.

## Approach 4: four responsibilities and a narrow transition-based slice

The accepted next experiment separated:

| Responsibility | Question it answers |
| --- | --- |
| Processor and observed state | What happened, to which player, and what do we now know? |
| Command execution | Did this command finish, and what typed result did it produce? |
| Drill behavior | Given this state and result, what should happen next? |
| Automation coordination | Which drills may start, run, stop, or resume? |

The existing scheduler remained the delivery queue, pause/throttle mechanism,
and sender-facing transport infrastructure. No workflow language, actor framework,
or new event-bus library was introduced.

Only the location probe moved to the new path. The remaining information queries
and regular drills retained their earlier contracts through a compatibility adapter.
That restriction was deliberate: evaluate the smaller model before migrating more.

### The pure drill decision

`InitialDrill.transition(state, result)` became synchronous. It no longer accepted
a scheduler/database, read a global username, scanned raw chat, or managed clocks.
Its helper in `definitions/initial/location-probe.ts` handled:

```text
New → request sail → AwaitSail
AwaitSail + mine / meadow / already-at-sea → Complete
AwaitSail + departed → request return → AwaitReturn(departure result)
AwaitReturn + confirmed arrival → Complete
Required command failure → Failed
```

The accepted departure result was carried in the next persisted state. This was
the answer to “how does step A pass information to step B?” The awaiting-return
state encoded the obligation, replacing a separate return-required flag. Failed
state retained prior waiting state for explicit restart reconciliation.

The coordinator's `InitialDrillAdapter` bridged this model to the old `execute`
contract. It derived UI progress, consumed results, applied transitions, queued
requested commands, and then ran the legacy information-query helper.

### Player-scoped command execution

New modules under `fishingfarm/src/modules/command-execution/` handled registered
sail/return commands, typed outcomes, response boundaries, pause-aware deadlines,
and movement reconciliation. `modules/players/` introduced stable local IDs with
normalized Twitch-login bindings. Runs, executions, and location evidence gained
player ownership.

`modules/processor/observations/` persisted a durable typed observation and location
evidence together. It required the trusted game author and a recognized addressee;
unaddressed weather was explicitly global. The processor notified the coordinator
after persistence through runtime wiring, removing the scheduler callback.

An execution linked an owning player/run/occurrence to an existing outgoing row.
A database constraint allowed one pending execution per player. Different players
could have independent executions. Response matching checked player, source,
channel, expected type, cursor, and actual attempt boundary. Known competing
commands made a response ambiguous rather than successful.

The coordinator transaction consumed the result, saved the next probe state, and
queued the next command together. Durable cursors and polling recovered missed
notifications and inspected cross-process delivery outcomes/deadlines. This was
not a purely event-only implementation.

### Recovery and sender changes

Queued/attempted work was adopted without duplicating the outgoing command.
Inherited work was reconciled before the new process's fresh probe. Failed
executions kept their original result; restart reconciliation could create a
separate record against the same delivery row to consume late evidence.

The sender preserved uncertain execution delivery after a crash instead of
blindly requeueing it. A claim released before transmission could be claimed again.
A legitimate fresh probe that matched a recently sent command was deferred through
the duplicate interval instead of rejected immediately.

The sender checked player/account ownership and readiness. The existing five-second
renewal/fifteen-second lease expiry remained. This experiment did not deliver
multiple live bot accounts, per-player UI, or fully migrate every legacy global
projection and schedule.

## What remains open for reconsideration

The last implementation was still a hybrid: a pure probe, an adapter, old query
polling, old drill contracts, separate recovery helpers, and shared executor logic.
The business transition became clearer, but the surrounding system remained large.
The archive should be treated as evidence and reusable behavior/tests, not as a
required foundation for the next design.

These are review questions, not already approved new requirements:

- Can an ordinary drill and its steps be read in one place without understanding
  the executor or adapter? Is a transition method the clearest presentation?
- What is the minimum durable progress needed, and which UI fields can be derived?
- Can recovery be expressed as a few shared rules rather than per-drill branches?
- Should the next prototype replace a complete small path instead of leaving two
  execution models coexisting? If incremental migration is used, what removes it?
- Where should player-scoped state and readiness live so multi-player support does
  not require undoing today's ownership boundaries?
- What guarantees can command-response matching honestly provide when game replies
  contain no request ID? Which ambiguous cases should wait or fail?
- Which abstractions reduce the amount of code someone must read, and which merely
  move that code into more files or inheritance layers?

The [architecture drivers](architecture-drivers.md), recorded after this
retrospective, add questions about a high-level dispatcher, cross-drill influence,
and team play.

There are real constraints independent of syntax: a local DB transaction cannot
atomically commit a remote game command, and a response may arrive after restart,
cancellation, or timeout. Exactly-once remote effects cannot be promised simply
because local queue insertion and state transitions are transactional.

## Verification evidence and its limits

At the end of the implementation turn, backend `bun run check` passed with 493 tests.
That covered database-access rules, lint, types, tests, and formatting. New tests
used in-memory databases and fake delivery, including interleaved players, raw
startup response parsing, migration/adoption, duplicate suppression, timeouts,
late replies, and recovery. No live game commands were used for acceptance.

This is a recorded result for the archived attempt. It is not proof that every
functional requirement was complete, that all recovery races were covered, or
that the architecture was sufficiently simple. The concern motivating this reset
is primarily understandability and design confidence despite those passing checks.

## Database rollback record

The inspection on 2026-10-04 found these migrations applied to the local development
database:

- `20260926120000_drills`
- `20260926130000_guild_xp_drill_id`
- `20260926140000_remove_unknown_location`

The later `20260927120000_player_executions` migration had not been applied there.
All five drill tables were empty. No outgoing commands or scheduled actions carried
drill ownership. The local production database had none of these feature migrations.
The Compose production path maps to that inspected production database on this host.

After a SQLite backup and a successful rehearsal on a copy, rollback removed only
those three ledger entries, the five empty drill tables, and the four feature-added
columns (`drill_run_id`, `drill_phase`, `required_location`, `expires_at`) from each
of `outgoing_commands` and `scheduled_actions`.

Hashes and counts verified unchanged row data across all 23 retained tables,
excluding the deliberately removed ledger rows/columns. Integrity and foreign-key
checks passed. Existing schedule statuses, manual commands, game observations,
authentication data, and unrelated schema were preserved. Production was not modified.
No game state or historical external command effects were “undone.”

The local backup and machine-readable verification report are outside Git under:

```text
fishingfarm/app-state/local/backups/drill-rollback-20261004T073711Z/
  before-rollback.sqlite
  rollback-preview.sqlite
  rollback-report.json
```

Checking out the archive does not itself migrate a database. Do not run the archived
runtime or its migrations against the cleaned database merely to inspect its code.
