# Message Scheduler

The Bot runtime queues outgoing commands in one durable outbox (`outgoing_commands`) with
two lanes:

- `emergency`: fishing-police answers. Only a hard pause holds them.
- `urgent`: drill commands from the command slot, in FIFO order.

Every row belongs to a player (`player_id`); older rows without one belong to the main
player. Each player's chat connection claims only that player's rows, emergency work first,
then urgent work, and starts at most one attempt per rolling second for that account. With
several players, several messages can go out in the same second. Twitch drops a message
identical to the account's previous one within 30 seconds, so such a duplicate is rejected,
or a filler command goes out first when the duplicate is a dispatcher command.

## API

```ts
scheduler.emergency.appendMessage(message);
scheduler.urgent.appendMessage({ message, playerId, executionId, expiresAt });

// Without a player, a pause holds everyone.
scheduler.pause(reason, playerId?);
scheduler.pauseUntil(reason, deadline, playerId?);
scheduler.pauseAllUntil(reason, deadline, playerId?);
scheduler.resume(reason, playerId?);

scheduler.claimNext(playerId);
scheduler.inspect(playerId?); // the main player by default
```

`inspect()` is read-only and returns one player's pending entries in both lanes, the pauses
that hold it, its throttle timing, the next candidate, and `blockedBy` explanations.

Commands, pauses, and delivery attempts are persisted in SQLite. Bot queues commands;
Twitch only claims and delivers them.

## Pausing

- `APP_RESTARTING` pauses urgent work for everyone as `maintenance`; `APP_RESTARTED`
  resumes it.
- A fishing-police question addressed to one of our players pauses that player's urgent
  work until it is answered or its deadline passes. The answer goes out from that player.
- Fishing sadness is a hard pause (`pauseAllUntil`) for the addressed player that also holds
  its emergency work until the deadline.
- A Twitch refusal on a player's connection, such as `msg_requires_verified_phone_number`,
  hard-pauses that player for an hour and logs the reason.

Pending commands stay durable while paused.

BullMQ remains responsible for incoming chat and Ollama jobs, but it is not used for outgoing
message ordering or delivery.
