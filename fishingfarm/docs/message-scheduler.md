# Message Scheduler

The Bot runtime queues outgoing commands in one durable outbox (`outgoing_commands`) with
two lanes:

- `emergency`: fishing-police answers. Only a hard pause holds them.
- `urgent`: drill commands from the command slot, in FIFO order.

Twitch claims emergency work first, then urgent work. It starts at most one attempt per
rolling second. Twitch drops a message identical to the account's previous one within 30
seconds, so such a duplicate is rejected, or a filler command goes out first when the
duplicate is a dispatcher command.

## API

```ts
scheduler.emergency.appendMessage(message);
scheduler.urgent.appendMessage({ message, playerId, executionId, expiresAt });

scheduler.pause(reason);
scheduler.pauseUntil(reason, deadline);
scheduler.pauseAllUntil(reason, deadline);
scheduler.resume(reason);

scheduler.inspect();
```

`inspect()` is read-only and returns the pending entries of both lanes, active pause
reasons, throttle timing, the next candidate, and `blockedBy` explanations for debugging.

Commands, pauses, and delivery attempts are persisted in SQLite. Bot queues commands;
Twitch only claims and delivers them.

## Pausing

- `APP_RESTARTING` pauses urgent work as `maintenance`; `APP_RESTARTED` resumes it.
- A fishing-police question addressed to us pauses urgent work until it is answered or
  its deadline passes.
- Fishing sadness is a hard pause (`pauseAllUntil`) that also holds emergency work until
  its deadline.

Pending commands stay durable while paused.

BullMQ remains responsible for incoming chat and Ollama jobs, but it is not used for outgoing
message ordering or delivery.
