# Message Scheduler

The Bot runtime plans work through one durable scheduler façade with four lanes:

- `emergency`: durable FIFO that bypasses pauses.
- `urgent`: durable deque with strict head prepend and FIFO tail append.
- `timed`: durable one-off and fixed-interval definitions materialized by Bot.
- `ordinal`: durable numeric priority queue (`0` highest, `9` lowest, default `5`).

Twitch chooses emergency, urgent, an eligible timed command, then ordinal work. It starts at most
one Twitch attempt per rolling second. Exact consecutive duplicate text is rejected.

## API

```ts
scheduler.urgent.prependMessageToHead(message);
scheduler.urgent.appendMessage(message);

scheduler.ordinal.appendMessage(message, priority);
scheduler.ordinal.reprioritize(id, priority);

scheduler.timed.scheduleMessage(message, {
  id: 'hourly-weather',
  schedule: {
    type: 'series',
    everySeconds: 3600,
    startAt,
  },
}, reconsider);

scheduler.timed.reschedule(id, schedule);
scheduler.timed.cancelSeries(id);
scheduler.timed.cancelSeriesByOccurrenceId(occurrenceId);

scheduler.remove(id);
scheduler.inspect();
```

`inspect()` is read-only and returns normalized urgent, timed, and ordinal entries, active pause
reasons, throttle timing, the next candidate, and `blockedBy` explanations for debugging.

Timed definitions, concrete outgoing commands, pauses, and delivery attempts are persisted in
SQLite. Bot materializes due occurrences; Twitch only claims and delivers concrete commands.
Missed occurrences from the last 15 minutes are materialized chronologically and older occurrences
are omitted.

## Pausing

`APP_RESTARTING` pauses selection for maintenance. `APP_RESTARTED` reconsiders missed timed
occurrences and resumes. `pauseUntil('ban', deadline)` persists the deadline and automatically
resumes when it expires. Urgent and ordinal messages remain durable while paused.

BullMQ remains responsible for incoming chat and Ollama jobs, but it is not used for outgoing
message ordering or delivery.
