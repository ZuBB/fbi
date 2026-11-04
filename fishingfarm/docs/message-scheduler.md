# Message Scheduler

The Bot runtime queues outgoing commands in one durable outbox (`outgoing_commands`) with
two lanes:

- `emergency`: fishing-police answers. Only a hard pause holds them.
- `urgent`: drill commands from the command slot, in FIFO order.

Every row belongs to a player (`player_id`); older rows without one belong to the main
player. Each player's chat connection claims only that player's rows, emergency work first,
then urgent work. An account waits 2 s after both its last attempt and its last confirmed
message: Twitch silently drops a regular account's message that arrives less than a second
after its previous one, and ignores an account for a while once it sends more than 20
messages in 30 s. The 2 s gap keeps an account at about 15; messages typed by hand on the
main account are not counted. With several players, several messages can go out in the
same second. Twitch drops a message identical to the account's previous one within 30
seconds, so such a duplicate is rejected, or a filler command goes out first when the
duplicate is a dispatcher command.

## Delivery modes

A row's `delivery_mode` says what happens when Twitch never confirms it (no USERSTATE
within 5 s):

- `report` (or empty): the row becomes `delivery_unknown` and its owner decides.
- `best-effort`: the same, but the dispatcher does not show the loss to the drill.
- `ensure`: the row becomes `redelivering` and the same text is resent a second later (and
  never sooner than the 2 s gap after the attempt allows), up to three times. Nothing else
  of that player goes out meanwhile, and the resend skips the
  duplicate guard and filler. That keeps Twitch's 30 s duplicate check meaningful: when a
  resend comes back as `msg_duplicate`, the original had landed and the row is `sent`.
  After the third unconfirmed resend the row becomes `delivery_unknown`. It is given up
  early, also as `delivery_unknown`, when no resend can start within 25 s of the first
  attempt, when a pause holds its lane, or when emergency work is waiting.

`delivery_attempts` records each step (`redelivering`, `duplicate_confirmed`).

## API

```ts
scheduler.emergency.appendMessage(message);
scheduler.urgent.appendMessage({
  message,
  playerId,
  executionId,
  expiresAt,
  deliveryMode,
});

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

The Bot runtime prunes this history every hour. A week after it was queued, a row with a
finished status (`sent`, `failed`, `delivery_unknown`, `skipped`, `rejected`, `cancelled`,
`expired`) goes, with its delivery attempts, unless the bot has not processed its send yet
or a pending command execution still reads it. Settled command executions older than a week
go too. Rows in flight (`pending`, `sending`, `redelivering`) are never pruned. Deletes run
in chunks of 2,000 rows so the Twitch runtime never waits long for the database.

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
