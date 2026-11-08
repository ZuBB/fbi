# Drills: architecture proposal

Status: accepted 2026-10-17. M0, M1, and the M3 drills are implemented on
`feat/drills-dispatcher` behind `AUTOMATION_MODE`; see
[Implementation status](#implementation-status) and the
[dispatcher runbook](../dispatcher-mode.md).
It answers the [architecture drivers](architecture-drivers.md), implements the
[functional requirements](functional-requirements.md), and draws on the
[architecture retrospective](architecture-retrospective.md). Facts about `main`
refer to commit `aee362a`; facts about the experiment refer to
`archive/drills-experiment-2026-10-04`.

## Recommendation in brief

Keep the transport, the parsers, and the safety subsystem. Replace the decider,
the processor's automatic reactions, and the scheduler's automation lanes with
one **player dispatcher** per player that pulls decisions from small, pure drills.

1. **One way in, one way out.** Game messages only update observed state. Commands
   only leave through the dispatcher. Nothing else reacts to chat or queues work.
2. **Decide when the command can be sent, not ahead of time.** No drill queues
   future commands. When the player is free to act, the dispatcher asks the
   active drills what they want to do *now*, given the current state. There is no
   queued work for one drill to invalidate in another.
3. **One command in flight per player.** A player is one avatar. Serializing their
   commands makes reply matching tractable without request IDs and gives the
   dispatcher a single, explicit point of arbitration.
4. **Drills read the world; they do not replay events.** A drill is a function
   from current facts plus a small private memory to the next step. The world is
   the progress, so restart, manual moves, police pauses, and drill switches need
   no special cases.
5. **Intent is data.** Runs, schedules, and fallback are persisted per player.
   The dispatcher, not a drill, owns them.
6. **The team layer is a client.** A future `TeamDispatcher` reads every player's
   world and drives player dispatchers through the same control port the addon uses.

The rest of this document explains why, shows the code shapes, and gives a
migration plan that replaces paths completely instead of running two models.

## Inputs

### Requirements in scope

Everything in the functional requirements. The parts that shape the architecture
are listed below.

- A startup drill that runs first and gates everything else.
- One blocking drill per player, with pre-loop/loop/stop phases.
- Concurrent nonblocking drills.
- Switching, one-time schedules with conditions, and stop targets.
- A ten-minute fallback.
- Restart recovery.
- Visible progress.
- Addon controls with idempotent requests.

The drivers add three more: cross-drill influence, a dispatcher that holds intent,
and team play.

### Non-functional requirements

| Concern | Target |
| --- | --- |
| Scale | 1 player now, a handful later. At most 1 send per second per account. Commands every 60 s or more per drill. |
| Latency | Seconds. A command round trip is about 2–5 s; nothing needs sub-second reaction except police answers, which already have their own path. |
| Delivery | Never blindly resend uncertain delivery. A game command may be applied without our knowing; the design must tolerate that. |
| Durability | Survive restarts of either process without duplicate movement or lost obligations. |
| Readability | A drill's behavior must be readable in one file without knowing transport or persistence. This is an acceptance criterion, not a preference. |
| Team | One developer plus AI agents. Prefer fewer concepts over clever ones. |

### Constraints

- Two processes, `twitch` and `bot`, share one SQLite file. Redis carries incoming
  chat and Ollama jobs. Keep this split: it came out of the connection-reliability
  work.
- Game replies carry no request ID. Correlation is by player, reply type, and time.
- Twitch rejects identical consecutive messages within about 30 s.
- Tests must never send live game commands.

### Assumptions to confirm

- **A1.** Each registered command gets its immediate reply within seconds. Long
  activities (gathering, mining) reply when they start; their end arrives later as
  a separate message.
- **A2.** A player performs one body action at a time. Queries (weather, profile,
  inventory, buffs, boat, scout) are cheap and can be interleaved between body
  actions.
- **A3.** Throughput is not a constraint. The fishing cooldown is at least 60 s.
- **A4.** Nobody plays the bot's account by hand while drills run. If someone
  does, replies may be misattributed; the design degrades gracefully but cannot
  guarantee correctness. See [Risks](#trade-offs-and-risks).
- **A5.** Each future team player is a separate Twitch account in the same channel.

## Why the previous architectures struggled

The retrospective records symptoms. These are the root causes as they appear in
the code.

**1. Nothing owns intent.** On `main`, "what the bot is doing" is spread across:
- hardcoded always-on rules in the decider (always fish, always scout, always be
  on water, hourly weather);
- `scheduled_actions` rows;
- in-memory schedule memory that is lost on restart;
- plan markers written into observed-state rows (`handledAt`, `fillerIssuedFor`).

A multi-step flow cannot be expressed without adding another global rule.

**2. Many writers, no arbiter.** Automatic commands come from four places:
- processor reactions (full-boat return, flipped-boat sail, state refresh);
- the 2-second decider poller (water recovery, scout, fishing, relocation);
- startup routines;
- timed series.

Water recovery alone has two writers. Each writer pushes work into a shared queue
and the queue has no notion of ownership, so every new interaction needs a
special case somewhere.

**3. Work is scheduled ahead and then repaired.** Commands are queued before they
can be sent, so later events have to cancel, gate, or reinterpret them:
- `required_position` gates claims;
- the water-recovery series has special cases in three places in
  `message-scheduler.ts`;
- the experiment added a sender-side relocation policy, run and phase ownership
  columns, a readiness lease, and expiry.

This is the mechanism behind "events in drill A alter the scheduling of drill B":
B's work was already in the queue when A's event changed the world.

**4. Events were routed to drills.** The experiment passed raw envelopes to every
active run (`observe()`), stored them again in `drill_events`, and let drills
mutate their progress in response. Each drill then had to rebuild "what is true
now" from a stream:
- location ended up in four stores;
- three different response matchers were written;
- `RunProgress` grew to 12 optional fields, at least 7 of them duplicates.

Only about 120 of Initial's 895 lines were business decisions.

**5. Drills held the infrastructure.** Definitions received `MessageScheduler`
with its database, so business steps were written in terms of queue mechanics.
The scheduler then imported drills back for eligibility, which created a cycle
between transport and behavior.

The design below removes each cause instead of mitigating it:

| Cause | Fix |
| --- | --- |
| 1 | Intent becomes persisted runs owned by the dispatcher. |
| 2 | There is one writer of automatic commands. |
| 3 | There is no ahead-of-time queue. |
| 4 | Only command results reach a drill; events only update the world. |
| 5 | Drills get a read-only world object and return plain values. |

## Proposed architecture

### Components

```text
                        addon overlay ──control WS──┐
                                                    ▼
┌──────────────────────────── bot process ─────────────────────────────────────┐
│                                                                              │
│  TeamDispatcher (future) ───── PlayerControl port ─────┐                     │
│                                                        ▼                     │
│  PlayerDispatcher  (one per player)                                          │
│    plan: runs, schedules, fallback          ← intent, persisted              │
│    lifecycle: startup gate, switching, stop rules, schedules, fallback       │
│    arbitration: which run may use the command slot next                      │
│        │ next(world, memory)                     ▲ CommandResult             │
│        ▼                                         │ (own commands only)       │
│  Drills (pure)  Initial · AggressiveFishing · GuildXpMining · Scouting ·     │
│                 Intelligence · Gardening · Banking · Expeditioning           │
│        │ Step = command | wait | done | fail                                 │
│        ▼                                                                     │
│  CommandSlot (per player): execution ⇄ outbox row, reply matching, timeout   │
│        ▲ reads                                                               │
│  World (read model): PlayerWorld per player + SharedWorld                    │
│        ▲ writes facts (monotonic, with message id)                           │
│  Processor: filter → detect → extract → persist   (no automatic commands)    │
│                                                                              │
│  Safety (independent): police answers on the emergency lane, pauses          │
└──────────────────────────────────────────────────────────────────────────────┘
        │ outgoing_commands (SQLite)                 ▲ Redis chatter.incoming
        ▼                                            │
┌──── twitch process ─────────────────┐              │
│ Sender: lanes, pauses, throttle,    │── IRC ─► game ─► IRC ── Chatter incoming
│ duplicates, expiry. No game rules.  │
└─────────────────────────────────────┘
```

| Component | Owns | Does not |
| --- | --- | --- |
| Processor | Turning a chat message into typed facts; idempotent and monotonic writes | Enqueue commands or decide anything |
| World | A read-only, typed view of facts for one player (and shared facts) | Write, query the game, or hold intent |
| Drill | Deciding the next step from facts and its memory | Touch the database, the clock source, the queue, or other drills |
| PlayerDispatcher | Intent, lifecycle rules, arbitration, wake-ups | Parse chat or deliver messages |
| CommandSlot | One in-flight command per player, its outbox row, reply matching, and timeout | Decide what to send |
| Sender | Delivering outbox rows safely | Know about locations, drills, or players' plans |
| Safety | Police answers, sadness, and maintenance pauses | Depend on drills |

### The dispatcher loop

The dispatcher runs one `step()` per player whenever something may have changed:
- a new observation for that player (an in-process call after the processor commits);
- a resolved command;
- a control request;
- the earliest wake time a drill asked for;
- a slow safety tick (about 2 s) that picks up changes written by the twitch process.

Each step is one synchronous SQLite transaction, so steps for a player never
overlap.

```ts
step(now: Date): Date | null {
  const world = readPlayerWorld(this.db, this.playerId, now);
  const slot = this.slot.settle(world, now);

  if (slot.result) {
    this.runs.deliverResult(slot.result);
  }

  this.lifecycle.apply(world, now);

  if (slot.busy || this.pauses.blockNormalWork(now)) {
    return slot.deadline;
  }

  const wakeTimes: Date[] = [];

  for (const run of arbitrationOrder(this.runs.active())) {
    const step = nextStep(run, world, now);

    this.runs.recordStep(run, step);

    if (step.kind === StepKind.Command && commandAllowed(run, step.command, world)) {
      this.slot.issue(run, step.command, now);

      return null;
    }

    if (step.kind === StepKind.Wait && step.until) {
      wakeTimes.push(step.until);
    }

    if (step.kind === StepKind.Done) {
      this.lifecycle.finishPhase(run, now);
    }

    if (step.kind === StepKind.Fail) {
      this.lifecycle.fail(run, step.reason, now);
    }
  }

  return earliest(wakeTimes);
}
```

Arbitration is one short function, and it is the only place that ranks drills:

```ts
// The only place that decides which drill may use the command slot first.
export const arbitrationOrder = (runs: Run[]): Run[] => {
  const startup = runs.filter(isStartupRun);

  if (startup.length > 0) {
    return startup;
  }

  return [
    ...runs.filter(isStoppingBlockingRun),
    ...runs.filter(isNonblockingRun),
    ...runs.filter(isActiveBlockingRun),
  ];
};
```

Nonblocking drills go before the blocking drill because their work is short and
time-sensitive: a scout candidate lives about 3 minutes, and weather is due at
HH:00:20. The blocking drill gets the slot whenever they are waiting, which is
almost always. Changing the policy means editing this function and its tests.

`commandAllowed` checks two declared tables. First, **ownership**: only the
startup run and the blocking run may issue body commands; nonblocking runs may
issue only queries and relocation. Second, **preconditions** keyed by command
(see [Command slot](#command-slot-and-reply-matching)). A disallowed command is
treated as a wait. The drill is asked again on the next step.

### Drills

A drill is a plain object. It can read only the world, its own memory, and `now`.

```ts
type DrillContext<Memory> = {
  world: PlayerWorld;
  memory: Memory;
  run: RunInfo; // id, startedAt, phase
  now: Date;
};

type Step =
  | { kind: StepKind.Command; command: CommandRequest; reason: string }
  | { kind: StepKind.Wait; until?: Date; reason: string }
  | { kind: StepKind.Done }
  | { kind: StepKind.Fail; reason: string };

type Drill<Memory> = {
  id: string;
  name: string;
  kind: DrillKind;
  implemented: boolean;
  initialMemory: Memory;
  preLoop?: CommandId[]; // blocking only; run once, in order
  stop?: CommandId[]; // blocking only; run in order when stopping
  loop: (context: DrillContext<Memory>) => Step;
  onResult?: (
    memory: Memory,
    result: CommandResult,
    world: PlayerWorld,
  ) => Memory | Failure;
};
```

- `loop` is **level-triggered**: it looks at the world and says what should happen
  next. It is called again after every change, so it must not assume that its
  last command succeeded.
- `onResult` receives only results of commands this run issued. It is optional
  and exists for the few facts the world cannot tell, such as "the probe caused
  this departure" or "the gather leg has started". It also receives the world as
  it stands after the reply, so a drill can keep what an answer reported, such
  as the inventory guild XP mining must not sell.
- Pre-loop and stop are data, run generically by the dispatcher with a cursor. They
  are empty by default, as the requirements state. `loop` is code, never data, so
  the experiment's "declared list plus a hand-written `execute`" cannot recur.
- Step helpers (`command`, `wait`, `done`, `fail`) are tiny constructors in
  `drills/drill.ts`.

The four drills with real behavior read as follows. These are intended to be
nearly the final code.

**Initial.** It is the experiment's probe plus queries, about 30 lines instead of 895.

```ts
type InitialMemory = { probed: boolean; mustReturn: boolean };

export const initialDrill: Drill<InitialMemory> = {
  id: 'initial',
  name: 'Initial',
  kind: DrillKind.Startup,
  implemented: true,
  initialMemory: { probed: false, mustReturn: false },

  loop: ({ world, memory, run }) => {
    if (memory.mustReturn) {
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

  onResult: (memory, result) => {
    if (!result.ok) {
      return failure(`${result.command}: ${result.reason}`);
    }

    if (result.command === FishingCommands.SAIL) {
      return { probed: true, mustReturn: result.outcome === Outcome.Departed };
    }

    return { ...memory, mustReturn: false };
  },
};
```

Every requirement of the probe is visible here:
- always sail;
- return only after a departure this probe caused;
- the obligation is carried in memory;
- queries are satisfied by fresh observations, not by "sent";
- any non-ok result fails startup, so nothing is resent.

Reply interpretation (mine, meadow, already at sea, departed, arrived) lives in
the command's reply table, not in the drill.

**Aggressive fishing.** No memory: the world says everything.

```ts
export const aggressiveFishingDrill: Drill<NoMemory> = {
  id: 'aggressive-fishing',
  name: 'Aggressive fishing',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: {},

  loop: ({ world, now }) => {
    if (world.occupation) {
      return wait(`Finishing ${world.occupation.kind}`, world.occupation.endsAt);
    }

    if (!world.location) {
      return wait('Location not observed yet');
    }

    if (world.location.value === CurrentLocation.Shore) {
      return command(FishingCommands.SAIL, 'Go fishing');
    }

    if (world.boat?.isFull) {
      return command(FishingCommands.RETURN, 'Sell the full boat');
    }

    if (world.cooldowns.fishing > now) {
      return wait('Rod cooldown', world.cooldowns.fishing);
    }

    return command(FishingCommands.FISHING, 'Fish');
  },
};
```

These cases need no code of their own:
- a flipped boat (location becomes shore, so the drill sails);
- a full boat during a police pause (still full afterwards, so it returns);
- a manual return (it sails again; to stay ashore, stop the drill);
- a switch from mining (it waits for the occupation to end).

**Guild XP mining.** Memory holds only the leg index.

```ts
const LEGS = [
  ResourcesCommands.Gather,
  FishingCommands.FISHING,
  ResourcesCommands.Dig,
  FishingCommands.FISHING,
] as const;

export const guildXpMiningDrill: Drill<{ leg: number }> = {
  id: 'guild-xp-mining',
  name: 'Guild XP mining',
  kind: DrillKind.Blocking,
  implemented: true,
  initialMemory: { leg: 0 },

  loop: ({ world, memory, now }) => {
    if (world.occupation) {
      return wait(`Finishing ${world.occupation.kind}`, world.occupation.endsAt);
    }

    if (!world.location) {
      return wait('Location not observed yet');
    }

    if (world.location.value === CurrentLocation.Sea) {
      return command(FishingCommands.RETURN, 'The cycle runs ashore');
    }

    const leg = LEGS[memory.leg];
    const readyAt = world.cooldowns.of(leg);

    if (readyAt > now) {
      return wait(`Waiting for ${leg}`, readyAt);
    }

    return command(leg, `Leg ${memory.leg + 1} of ${LEGS.length}`);
  },

  onResult: (memory, result) => {
    if (!result.ok) {
      return memory;
    }

    return { leg: (memory.leg + 1) % LEGS.length };
  },
};
```

The leg advances when gathering or digging *starts*. The next leg still waits,
because the world reports the occupation until the actual "returned" message
arrives. That satisfies "an expired activity timer does not prove completion"
without extra state.

**Scouting.**

```ts
export const scoutingDrill: Drill<{ relocatedTo?: string }> = {
  id: 'scouting',
  name: 'Scouting',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},

  loop: ({ world, memory, now }) => {
    const candidate = world.scoutCandidate;

    if (
      candidate &&
      candidate.id !== memory.relocatedTo &&
      candidate.expiresAt > now &&
      world.location?.value === CurrentLocation.Sea &&
      shouldRelocate(world.activeSpot, candidate, now)
    ) {
      return command(relocateTo(candidate), `Move to ${candidate.name}`);
    }

    if (world.cooldowns.scout > now) {
      return wait('Scout cooldown', world.cooldowns.scout);
    }

    return command(SocialCommands.SCOUT, 'Scout');
  },

  onResult: (memory, result) => {
    if (result.command !== SocialCommands.RELOCATE) {
      return memory;
    }

    return { relocatedTo: result.request.candidateId };
  },
};
```

`shouldRelocate` is today's `location-movement-policy.ts`, moved beside the
drill. The rules about deferred candidates follow from the design:
- they are reconsidered whenever the location changes;
- expired ones are ignored;
- eligibility is rechecked immediately before delivery.

All of this holds because the drill is asked at dispatch time and the relocate
precondition is checked again then. Stopping scouting withdraws its unsent
command.

**The rest.**
- **Intelligence** waits until the next HH:00:20 after the last weather
  observation, then asks for weather. It also refreshes buffs and boat details
  when the world marks them stale; today that is a processor reaction
  (`enqueue-state-refresh.case.ts`).
- **Gardening and banking** return `done()` immediately.
- **Expeditioning** has `implemented: false`, so the dispatcher rejects starts and
  schedules for it.

### Command slot and reply matching

The command registry already lists every game command. It gains the knowledge
that is currently scattered among the processor, decider, and scheduler:

```ts
[FishingCommands.SAIL]: {
  id: FishingCommands.SAIL,
  text: 'виплисти',
  cooldownSeconds: 0,
  body: true,
  replyTimeoutSeconds: 180,
  replies: {
    [BotsMessageType.BOAT_LEFT_MARINA]: Outcome.Departed,
    [BotsMessageType.ALREADY_ON_WATER]: Outcome.AlreadyAtSea,
    [BotsMessageType.STILL_BUSY_WITH_MINING]: Outcome.InMine,
    [BotsMessageType.STILL_BUSY_WITH_GATHERING]: Outcome.InMeadow,
  },
},
```

Preconditions stay out of the protocol package. They live in one table beside the
slot, for example `relocate: world.location is sea`. That table and the ownership
rule are the complete list of "what may happen when". A reviewer can check them
against game knowledge in one place.

The slot is one row per player in `command_executions`, with a partial unique
index so at most one is pending. This keeps the experiment's best idea and drops
its adapters.

1. **Issue.** In one transaction, insert the execution and its outbox row. The
   outbox row carries `player_id`, `execution_id`, and `expires_at` (about 30 s).
2. **Settle.** Run on every step:
   - **Outbox row expired, failed, or rejected:** result `NotSent`.
   - **`delivery_unknown`:** result `Uncertain`. Never resent automatically. The
     drill decides from the world: Initial fails; a level-triggered drill simply
     looks at the location again.
   - **Sent:** the first observation for this player satisfies all of the
     following:
     - from the game bot;
     - newer than the attempt;
     - a type in the command's reply table.

     Its type maps to an outcome, with its message ID and time as evidence.
   - **Timeout:** the deadline is measured from the attempt and extended by time
     spent in the game-maintenance pause (salvage `execution-clock.ts`). A late
     reply still updates the world but never changes the recorded result.
3. **Deliver.** The result goes to the run that issued it, once. If that run has
   ended, the result is recorded and ignored.

Commands that produce no reply declare it and are settled when sent. Manual
commands from the overlay also take the slot, with no owning run, so they never
interleave with drill commands.

Two processor changes support this. First, the filter stage stops dropping
replies that are outcomes of registered commands, such as "вудка ще сохне", so
they settle the slot instead of timing out. Second, the processor records each
accepted message in an `observations` log keyed by message ID. That makes the
processor idempotent under BullMQ retries and gives the matcher one source to
read.

### World model

`readPlayerWorld(db, playerId, now)` builds a plain, frozen object from the
existing observed-state tables. It is the only way drills see state.

```ts
type PlayerWorld = {
  player: PlayerId;
  location: Fact<CurrentLocation> | null; // value, observedAt, messageId
  occupation: { kind: Occupation; endsAt: Date } | null;
  boat: { load: number; capacity: number; isFull: boolean } | null;
  cooldowns: Cooldowns; // fishing, scout, gather, dig: ready-at times
  scoutCandidate: ScoutCandidate | null;
  activeSpot: ActiveSpot | null;
  inventory: Fact<Holdings> | null;
  profile: Fact<Profile> | null;
  shared: SharedWorld; // weather, two-day event
  observedSince(fact: FactName, since: Date): boolean;
};
```

- **Location becomes one persisted fact.** The processor writes it from the
  messages that prove it, replacing `player-water-position`. That gives one store
  instead of the experiment's four.
- **Writes are monotonic.** An older `occurred_at` never overwrites a newer one,
  and every fact keeps its source message ID. On `main`, upserts overwrite
  unconditionally.
- **Derived values are computed here, once.** For example, the fishing ready-at
  time (today's `fishing-cooldown.ts`) and whether the boat is full.

### How drills influence each other

There is no "scope of drill A" for events. Events update the world; every drill
reads the same world; the dispatcher asks each drill afresh whenever the slot is
free. Influence therefore has exactly three visible channels:
- the shared world;
- the ownership and precondition tables;
- the arbitration order.

| Interaction from the requirements | Today or in the experiment | In this design |
| --- | --- | --- |
| Scouting relocates while a blocking drill runs | Sender-side eligibility, cancellation by owner | The blocking drill sees the new spot in the world; nothing was queued to repair |
| A blocking drill goes ashore, to the mine, or to the meadow while a relocation is pending | Gate rows on `required_location` and expiry | The relocate precondition fails at dispatch; scouting asks again later or the candidate expires |
| Police or ban pause | Pauses plus a fix to keep the full-boat return across the pause | The dispatcher issues nothing while paused; afterwards drills re-derive their next step |
| The boat flips | Processor reaction and decider water recovery, two writers | The blocking drill sees shore and sails |
| A switch during an in-game activity | Reconciliation helpers and an adoption flag | The replacement sees the occupation and waits |
| Condition evidence is needed while no drill asks for it | A coordinator refresh timer | The dispatcher's one built-in request refreshes inventory and profile while conditions are pending |

### Players and teams

- **Players.** A `players` table maps a stable ID to a Twitch login, seeded from
  today's hardcoded `senderUsername`. The processor resolves the addressee to a
  player. Every new table carries `player_id`, and each `PlayerDispatcher` handles
  one player. The partial unique indexes for "one blocking run" and "one active
  run per drill" are per player; the experiment's were global.
- **Shared facts.** Weather and two-day events are global, as the experiment
  already decided. Scouted spots are global too. Buffs, location lifecycle, and
  the buff projection are global on `main` and become per-player when the second
  player arrives.
- **`PlayerControl`.** `snapshot`, `start`, `stop`, `schedule`, `cancelSchedule`,
  `setFallback`, all with request IDs. The control websocket is one adapter for
  it.
- **`TeamDispatcher`.** Another adapter, in-process. It reads every
  `PlayerWorld` plus `SharedWorld` and starts or stops drills on players. For
  example: player A scouts for the team while B and C fish aggressively, and B and
  C read A's scouted spots from shared facts.

  It needs no change to drills or to player dispatchers, which is the "easy
  addition" the drivers ask for. Concrete team behaviors are still undefined, so
  only the seam is designed now.
- **Transport.** The outbox row carries `player_id`. The sender uses that
  player's connection, throttle, and duplicate window, because Twitch limits are
  per account. Until there is a second account, there is one connection.

### Persistence

New tables:

| Table | Columns (main ones) | Notes |
| --- | --- | --- |
| `players` | `id`, `twitch_login` unique | Seeded with the current account. |
| `drill_runs` | `id`, `player_id`, `drill_id`, `status`, `phase`, `cursor`, `memory` JSON, `memory_version`, `limits` JSON, `last_step` JSON, `reason`, timestamps | `cursor` indexes pre-loop/stop lists. `last_step` is a display cache (waiting reason) overwritten each step. |
| `drill_schedules` | `id`, `player_id`, `drill_id`, `start_at`, `requirements` JSON, `limits` JSON, `status`, `run_id`, `created_at` | One-time only. |
| `player_settings` | `player_id`, `fallback_drill_id`, `adopted_at`, `background_defaults_applied` | Typed columns, not a key-value bag. |
| `command_executions` | `id`, `player_id`, `run_id` nullable, `command_id`, `request` JSON, `outgoing_id`, `status`, `result` JSON, `created_at`, `settled_at` | Partial unique index: one pending per player. |
| `observations` | `message_id` PK, `player_id` nullable, `type`, `occurred_at`, `payload` JSON | Accepted game messages only. Prune after N days. |
| `control_requests` | `id`, `payload_hash`, `result` | Idempotent controls, salvaged from `drill_requests`. |

Changed tables:
- `outgoing_commands` gains `player_id`, `execution_id`, and `expires_at`. It loses
  `required_position`.
- Observed-state writers gain a source message ID and monotonic guards.

A run's status is one of `queued`, `starting`, `running`, `stopping`, `stopped`,
`completed`, and `failed`:
- `queued` is the replacement waiting for the previous blocking drill's stop
  sequence, which replaces the experiment's `pending-start` setting.
- `starting` covers pre-loop and `stopping` covers stop, as the UI requires.

### Recovery rules

These rules are shared by every drill; no drill has recovery code.

1. **Nothing in memory matters.** Runs, executions, outbox, observations, and
   facts are durable. Restart rebuilds everything by reading tables.
2. **Settle the slot first.** On startup the dispatcher waits until the processor
   has drained the incoming backlog, then settles the pending execution. Its
   result is delivered to the run that owns it before any new decision.
3. **Unsent drill commands from a previous process never go out.** They carry
   `expires_at`. Startup also withdraws them explicitly.
4. **Initial is recreated on every startup.** The new run inherits only
   `mustReturn` from the previous Initial run. Order: settle the slot, then honor
   an inherited return, then probe afresh.
5. **Regular runs resume with their memory.** Because they are level-triggered,
   they re-derive the next step from the world. Stop rules are evaluated before
   any of them is asked.

Compare the experiment, which needed about 390 lines of per-drill recovery and
progress-upgrade code for Initial alone.

### Transport and process boundary

The twitch process keeps everything that works:
- the outbox state machine and its delivery attempts;
- connection-generation checks;
- lanes, durable pauses, and the persisted throttle;
- the emergency path.

It loses its game knowledge:
- **Removed:** the `required_position` gate (it read the `inventory` table inside
  the twitch process), the three water-recovery special cases, and the hardcoded
  return text in `delivery-outcome-service.ts`.
- **Added:** `expires_at` (expired rows become `expired`) and a generic
  "duplicate → send a filler first" rule, replacing the water-recovery exemption.
  The 30-second duplicate rule belongs to Twitch, not to any drill.
- **Changed:** on restart, `sending` rows that belong to an execution become
  `delivery_unknown` instead of `pending`. This keeps the experiment's sender
  honesty.

The readiness lease is not needed:
- the dispatcher issues nothing before Initial completes;
- a crashed bot leaves at most one unsent row, which expires within seconds.

The lease would only help if those two properties were false.

After cutover, only two lanes have producers: the emergency lane (police) and the
normal lane (dispatcher and manual). The timed and ordinal lanes, series
materialization, and the dead `reconsider` callbacks can then be deleted. That
removes a large part of the 1,044-line `message-scheduler.ts`.

## Fate of existing modules

| Module | Decision |
| --- | --- |
| `chatter/`, `token-manager/` | Keep unchanged. |
| `scheduler/` | Keep the outbox core, pauses, throttle, and emergency lane. Remove game rules, then the timed and ordinal lanes after cutover. Add expiry and player ownership. |
| `processor/` stages 00–90 | Keep the detectors, extractors, and persistence. Add the observation log, monotonic writes, and message IDs. Pass outcome replies through the filter. Fix `detect-still-gathering`, which matches the mining text. |
| `processor/` stage 91 | Delete the automatic commands: full-boat return, flipped-boat sail, state refresh. Move the sadness and maintenance pauses to safety. |
| `decider/` | Dissolve it. `police-question/` moves to safety. `fishing-cooldown.ts` moves to the world model. `location-movement-policy.ts` moves beside scouting. `water-recovery.ts`, `command-response-schedules.ts`, `permanent-schedules.ts`, and `location-movement-decision.ts` are deleted; drills replace them. |
| `control/` | Replace the demo `ControlEngine` with `PlayerControl`. Keep manual `chat.command`, routed through the slot. |
| `maintenance/` one-time plans | Retire them once Guild XP mining and schedules exist. Adoption imports an existing plan once, per the requirements. |
| New `world/` | `readPlayerWorld`, `readSharedWorld`, and fact helpers. |
| New `command-slot/` | Executions, settling, matching, timeouts, and the preconditions table. |
| New `dispatcher/` | The `PlayerDispatcher` loop, `arbitration.ts`, `lifecycle.ts`, `schedules.ts`, `run-store.ts`, and `player-control.ts`. |
| New `drills/` | `drill.ts` (contract and step helpers), `registry.ts`, and one file per drill. |
| New `safety/` | Police answers and pauses, moved as they are. |

An import rule enforced in CI keeps the boundary honest: `drills/**` may import
only `world` types, command IDs, and `drills/drill.ts`. There is already a
`db:check-access` script; this is the same kind of check.

## Requirements coverage

| Requirement | Mechanism |
| --- | --- |
| One blocking run, concurrent nonblocking runs, no duplicate active runs | Per-player partial unique indexes; `lifecycle.start` |
| Pre-loop once, resumable without replay; stop sequence | `phase` + `cursor` over data lists |
| Stopping cancels pending work | Nothing is pre-queued; the single unsent command is withdrawn |
| Switch waits for the stop sequence; replaced drill does not resume | `queued` replacement; lifecycle rule |
| Switching does not end an in-game activity | Level-triggered drills see the occupation and wait |
| Visible progress | Run status, phase, cursor, `last_step`, timestamps, reason |
| Location only from observed outcomes; old evidence never wins | Processor writes location facts monotonically with message IDs |
| Relocation only at sea; recheck before delivery; cancel on stop | Precondition table, decide-at-dispatch, expiry, withdrawal on stop |
| Initial: always probe; conditional return; queries; fail on any non-ok; no resend | The Initial drill plus slot outcomes and the startup gate |
| Initial's 3-minute unpaused timeout, preserved across restart | Per-command timeout from the attempt, extended by the maintenance pause; persisted |
| Late replies update state but never revive anything | The world always updates; a settled result is final |
| Resume active runs after Initial; recheck stop rules first | Recovery rules 2–5 |
| First adoption of legacy automation | One function run at first dispatcher start |
| Ten-minute fallback with the stated exceptions | Lifecycle rule over runs started this boot |
| One-time schedules, all requirements to start, any target to stop, ordering | `schedules.ts` plus the dispatcher's condition refresh |
| Addon controls, snapshots, idempotent retries | `PlayerControl` + `control_requests` |
| No drill commands while startup reconciles or the bot is down | Startup gate + expiry; no lease needed |
| Safety independent of drills | `safety/` has no drill imports |
| Multi-player isolation | `player_id` on every new table; per-player dispatcher and slot |

## Alternatives considered

**Keep the experiment's coordinator and finish the migration.** Rejected. It
keeps ahead-of-time queues, event routing to drills, and sender-side eligibility,
which are the causes listed above. Finishing it means migrating every drill onto
the executor and then deleting most of the coordinator anyway.

**Durable workflow scripts (generators with journal replay, Temporal-style).**
The most readable for linear flows: `const r = yield sail()`. Rejected for now:
- drills must be deterministic;
- code changes break in-flight replays;
- endless loops need "continue-as-new";
- the engine is another concept to own.

Most drills are loops that should react to the world, which level-triggered
functions do better. Worth revisiting for one long linear drill, such as
expeditions.

**State-machine library (XState or similar).** Rejected. It adds a dependency and
ceremony for drills that are 10–40 lines. Initial has three states, which fit in
two booleans.

**Full event sourcing (rebuild the world from the observation log).** Rejected as
the source of truth. The existing fact tables work. The observation log is added
for matching, idempotency, and diagnostics without becoming a projection engine.

**Behavior trees or utility scoring.** Rejected. The proposed arbitration is a
fixed priority list, which is the smallest useful version of the same idea.

## Trade-offs and risks

| Choice | Cost | Mitigation or revisit trigger |
| --- | --- | --- |
| One in-flight command per player | A lost reply blocks the player until timeout | Per-command timeouts. Revisit only if commands must overlap, e.g. queries during a long reply. |
| Level-triggered drills rely on a correct world | A wrong fact misleads every drill | It is centralized and unit-tested in one place; today the same bugs are spread across writers. |
| Resending is allowed for regular drills | A command may run twice when delivery was uncertain | The game rejects most duplicates with a typed reply (already at sea, rod not ready). Initial never resends. |
| No reply request IDs | A reply to a hand-typed command can settle the slot | Assumption A4. The bot drops its own echoes today; recording them would let the matcher mark such cases ambiguous. |
| Polling tick across processes | Up to about 2 s of extra latency after a send | Acceptable at this scale. In-process wake-ups cover the common path. |
| Deleting the decider and processor reactions | Behavior changes in edge cases | One explicit change: a manual return with no blocking drill running no longer triggers a re-sail. |

## Migration plan

Replace whole paths behind one switch; never run two automation models at once.
`AUTOMATION_MODE=legacy|dispatcher` is read once in `bot-runtime.ts`. In
`dispatcher` mode the legacy pieces are not started:
- decider automation;
- permanent schedules;
- the stage 91 automatic commands.

There is no adapter between the two models.

**M0 — Foundations (no behavior change).**
- Command registry: reply tables, `body` flag, and timeouts. Add the gather and
  dig commands, salvaged from the experiment.
- Processor: `players` table, observation log, monotonic writes with message IDs,
  location as a fact, and outcome replies passed through the filter.
- `readPlayerWorld`, with fixture tests.
- Fix the gathering detector.

**M1 — Core behind the switch.**
- Dispatcher, slot, lifecycle without schedules, and arbitration.
- Initial, Aggressive fishing, Scouting with relocation, and Intelligence.
- Minimal `PlayerControl` (start, stop, snapshot).
- A deterministic fake-game harness (see Testing).

**M2 — Cut over and delete.** Run `dispatcher` mode in production. Then delete:
- the decider automation and water recovery;
- command-response and permanent schedules;
- stage 91 reactions;
- the scheduler's game rules.

The codebase is smaller after this step than before M0.

**M3 — Remaining drills and UI.**
- Guild XP mining (retire the maintenance cycle).
- The empty drills and the Expeditioning stub.
- The addon drill panel, salvaging `DrillPanel.tsx` and resend-on-reconnect.

**M4 — Schedules, conditions, fallback, and legacy adoption.** Then remove the
timed and ordinal lanes.

**M5 — More players.** Per-player buffs and the location lifecycle, per-account
connections in the sender, several `PlayerDispatcher`s, then the `TeamDispatcher`.

## Testing

- **Drills.** Table-driven unit tests: a world fixture plus memory produce a
  step. No database.
- **Slot and matcher.** Port the experiment's `command-executor` scenarios:
  - interleaved players;
  - stale or pre-delivery replies;
  - timeouts and late replies;
  - uncertain delivery.
- **Dispatcher.** Deterministic simulations with a fake clock and a fake game. The
  fake game turns sent commands into scripted raw replies and feeds them through
  the real processor; the experiment's `startup-fixture.ts` is the starting point.
  The experiment's test titles (see the retrospective) become the acceptance
  checklist.
- **Safety.** Docker dev currently sets `SKIP_COMMAND_SENDING_COMMANDS: ""`, which
  sends every command to the live channel. Dispatcher mode should default to a
  dry-run sender in dev until that is changed deliberately.

## Answers to the retrospective's open questions

- **Can a drill be read in one place?** Yes. Each drill is one file with no
  infrastructure imports, and the examples above are close to final. A transition
  method was the right idea, but level-triggered `loop` plus optional `onResult`
  reads better for loops.
- **Minimum durable progress?** Run status, phase, cursor, and a few fields of
  drill memory. The waiting text is a cache.
- **Recovery as shared rules?** Yes, five rules, none per drill.
- **Replace a complete path or migrate incrementally?** Replace, behind one
  switch, then delete (M2).
- **Where does player-scoped state live?** In `player_id` on every new table, the
  `PlayerWorld` reader, and one dispatcher per player. Global facts are named
  explicitly in `SharedWorld`.
- **What can reply matching guarantee?** With one in-flight command per player and
  typed reply tables, a reply is attributed correctly unless the same account is
  played by hand at the same time. Ambiguous or uncertain cases are explicit
  results (`Uncertain`, `Timeout`), never guessed successes.
- **Which abstractions reduce reading?**
  - Do reduce it: the world object, the command reply tables, one arbitration
    function, and plain-object drills.
  - Do not: class hierarchies, executors per phase, and adapters. None of those
    are proposed.

## Decisions needed from the owner

Answers recorded on 2026-10-17 follow each question.

1. **Command preconditions.** Which commands work at sea, ashore, in the mine, and
   in the meadow? In particular: can you scout or query while mining or gathering?
   *Not answered; implemented from recorded chat and still to confirm.* Return and
   relocation need the sea; fishing needs sea or shore; gathering and digging need
   the shore; scouting and queries are allowed anywhere, as legacy did, and logs
   show no busy replies to them.
2. **Reply timeouts.** Should 3 minutes apply to every command or only to Initial?
   A shorter default (about 30–60 s) keeps the slot moving after a lost reply.
   *30 s by default; Initial keeps 3 minutes.*
3. **Arbitration default.** Nonblocking drills first, as proposed, or the
   blocking drill first? *Nonblocking first.*
4. **Manual play.** Should playing by hand on the bot's account while drills run
   be supported? If yes, record own echoes so the matcher can mark ambiguity.
   *Yes; own messages are recorded and hand-typed commands make results ambiguous.*
5. **Water recovery semantics.** Is it acceptable that with no blocking drill
   running, nothing re-sails automatically? *Accepted as proposed.*
6. **Maintenance plans.** Retire the one-time maintenance CLI once Guild XP mining
   and schedules exist, or keep the timed lane for it? *Open; belongs to M4.*
7. **Team accounts.** Confirm one Twitch account per player, all in the same
   channel. *Confirmed: one account per player, all in `homkasfishingbot`.*

## What to revisit as the system grows

- If one drill becomes a long linear script (expeditions), consider generator
  scripts with replay for that drill only.
- If team play needs simultaneous actions across players (raids), the
  `TeamDispatcher` may need its own clock and a barrier between player
  dispatchers.
- Drills asking each other for things. Sea boss fights (November 2026) run on a
  `HACK(sea-boss)`: a background drill that claims the avatar while the blocking
  drill waits; see [Sea boss (temporary)](../dispatcher-mode.md#sea-boss-temporary).
  The idea for replacing it is to grow the `TeamDispatcher` into a mediator. It
  would have rules (world condition → interrupt a player's blocking drill and resume
  it afterwards, with interrupt and resume as a lifecycle action) and a request board.
  On the board, drills declare what they `provide` and what they `need`, and the
  mediator routes the needs: aggressive fishing → gardening → market, for example.
- If queries must overlap long replies, allow a second in-flight query when its
  reply types are disjoint from the pending command's.
- Observation log retention and size.
- If reading the world from SQLite on every step ever shows up in profiles, cache
  it in memory and invalidate it on writes. At current volumes it will not.

## Implementation status

As of 2026-10-19 on `feat/drills-dispatcher`:

| Milestone | State |
| --- | --- |
| M0 foundations | Done. Command reply tables, `body` flags, gather and dig commands, `players`, the `observations` log, the world reader, and detector fixes. |
| M1 core | Done behind `AUTOMATION_MODE=dispatcher`, with a dry-run default in development. |
| M2 cutover and deletion | Done: legacy automation and maintenance plans were removed (2026-10-22). |
| M3 drills | Guild XP mining, Gardening, Banking, and the Expeditioning stub are done. The overlay panel is not; the protocol types exist on both sides. |
| M4, M5 | Not started. |

Where the code differs from the text above:

- **Location is the latest evidence in the observation log**, not a separate fact
  table. Reading the newest observation by game timestamp gives the same guarantees:
  one store, older evidence never wins, and the message ID travels with the value.
  Boat load, cooldowns, scout candidates, and staleness are read the same way.
- **Overdue activities.** An expected end time never ends an activity. When it is
  more than two minutes overdue, the dispatcher sends one return probe at most every
  ten minutes. Ashore, in the mine, or in the meadow it is refused, and the refusal
  says where the player is. It used to be a sail probe, which left the marina when
  the return had been missed while the host slept.
- **Retries.** A command that came back unanswered (not sent, timeout, uncertain,
  ambiguous) holds its run for 15 s, so a dry run or a lost reply cannot spin.
- **Duplicates.** Twitch's 30-second duplicate rule is checked per account, and a
  dispatcher command sends a filler first instead of being rejected.
- **Restarts during the startup probe.** A late answer to the previous boot's probe
  passes its return obligation to the new Initial run.
- **Adoption** never replaces a blocking drill chosen during startup.
- **Import boundary.** `bun run drills:check-imports` is part of `bun run check`.
