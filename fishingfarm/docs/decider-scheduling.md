# Decider Scheduling Notes

## Goal

Add a small v1 scheduling layer to `decider` for sending bot commands later or repeatedly.

The v1 API should stay intentionally simple and readable. More advanced bot-safety behavior can be added after the basic scheduling model is working.

V1 schedules are in-memory and internal-only. The decider reads persisted `states`, decides which command should be sent when, and calls the scheduler API directly.

Permanent schedules belong in `src/modules/decider/permanent-schedules.ts`. Keep one-off or state-driven rules out of that file unless they should always exist when decider starts.

## V1 Scope

Support one-shot execution by relative delay:

```ts
scheduler.runIn(command, duration.seconds(30), { id: 'weather-soon' });
scheduler.runIn(command, duration.clock(1, 30), { id: 'market-later' });
```

Support one-shot execution by wall-clock time:

```ts
scheduler.runAt(command, timeOfDay(14, 30, 0), { id: 'daily-check' });
```

Support repeating execution by interval:

```ts
scheduler.repeatEvery(command, duration.seconds(30), { id: 'poll-weather' });
scheduler.repeatEvery(command, duration.clock(1), { id: 'hourly-weather' });
```

Generic hourly permanent commands should start at `*:00:01`. Weather is a special case and should start at `*:00:20`.

Current permanent repeats:

- `розвідка` is scheduled from the latest stored command response time until `07:00`

Current temporary repeats:

- `р` is scheduled from the latest stored command response time until `07:00`

When no response time exists yet, decider schedules the first command immediately.
After a command is issued, the same stored response timestamp is not used again;
the next occurrence waits for processor to store a newer game response time.
When both commands are due together, `розвідка` is offset by two seconds. Chatter
also enforces the global outgoing send limit: only one command may be sent every
two seconds, regardless of which scheduler or decider rule produced it.

The calculated interval currently uses `command.cooldownMs * modifier`, where the modifier comes from state. The modifier is `1` until the real state value is wired in.

Repeating schedules may optionally define a start and end bound:

```ts
scheduler.repeatEvery(command, duration.seconds(30), {
  id: 'bounded-repeat',
  startIn: duration.seconds(10),
  endIn: duration.minutes(5),
});

scheduler.repeatEvery(command, duration.seconds(30), {
  id: 'wall-clock-repeat',
  startAt: timeOfDay(14, 30, 0),
});
```

## Time Parsing

V1 should avoid user-facing text parsing. Use typed helpers instead:

- `duration.seconds(10)`
- `duration.minutes(5)`
- `duration.hours(2)`
- `duration.clock(hh, mm, ss)`
- `timeOfDay(hh, mm, ss)`

For `timeOfDay(hh, mm, ss)`, treat the value as local runtime wall-clock time unless a later design introduces explicit server time or timezone handling.

If a `timeOfDay(...)` value has already passed today, schedule it for the next day. This keeps the API useful without needing date handling in v1.

## Schedule Behavior

- One-shot schedules execute once, then complete.
- Repeating schedules execute at fixed intervals.
- `start in` and `start at` delay the first run.
- Without an explicit start, repeating schedules start after the first interval rather than immediately.
- `end in` is relative to schedule creation time.
- When a process restart or runtime lag misses one or more executions, v1 should skip missed runs instead of catching up.
- Use stable `id` values for state-driven schedules so repeated decider polls do not create duplicate timers.
- Passing an existing `id` returns the existing schedule unless `replace: true` is provided.

## Control Operations

Even in v1, schedules should be identifiable so decider rules can inspect and stop them:

```ts
scheduler.list();
scheduler.cancel('hourly-weather');
```

Pause and resume can wait until a later version.

## Later Ideas

These are useful for a game bot, but intentionally out of v1:

- jitter/randomization, such as `repeat fish every 30s jitter 5s`
- max run count, such as `repeat scan every 10s max 12`
- pause and resume schedule controls
- concurrency policy when a previous command is still running: `skip`, `queue`, `replace`, or `allow-overlap`
- command cooldowns and rate limits
- conditional schedules, such as only while online, only while enabled, until inventory is full, or until a game event occurs
- explicit timezone/server-time support
- cron-like daily or weekly schedules
- persistence and recovery policy beyond skipping missed runs

## Implementation Notes

- Keep the scheduler in `decider`; it should produce the same outgoing command behavior as any other decider action.
- Prefer a small internal schedule model over general cron syntax.
- Store enough schedule metadata to list and cancel active schedules.
- Keep schedule timing separate from state-driven decider rules so rules can be tested without waiting on timers.

## Fishing Police

Fishing police checks are persisted as normal chat messages, then the processor
immediately enqueues a stable `fishing-police-question` job when the message type
is `BotsMessageType.FISHING_POLICE`. This path does not use decider state or
scheduling.

The job has an internal deadline of `110s` from the message timestamp. A
dedicated `fbi.ollama.questions` worker skips expired jobs, otherwise it asks
local Ollama and immediately sends the result through the normal outgoing chat
queue.

Required local setup:

```sh
ollama serve
ollama pull qwen3:8b
```

Config:

- `OLLAMA_HOST`, default `http://127.0.0.1:11434`
- `FISHING_POLICE_OLLAMA_MODEL`, default `qwen3:8b`
- `FISHING_POLICE_OLLAMA_KEEP_ALIVE`, default `30s`
