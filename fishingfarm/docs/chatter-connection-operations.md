# Chatter connection operations

## State and recovery

The application sends only in `ready`, which requires the active transport generation to be ready and joined to the configured channel. Transport setup maps through `connecting`, `authenticating`, and `joining`. A questionable acknowledgement enters `degraded`; socket loss or stale health enters `recovering`.

All recovery triggers share one operation. The current transport reconnects first. Terminal authentication failure, failed transport recovery, or the non-extending 60-second recovery deadline replaces the client. Transport phase deadlines and jittered backoff remain owned by `@tmi.js/chat`.

Runtime timer-gap warnings compare wall and monotonic elapsed time. A large wall gap alongside missing periodic work indicates host, container, or process suspension rather than a requested reconnect delay.

## Uncertain delivery

If `say()` may have written a command but acknowledgement is lost, the scheduler records `delivery_unknown`. These rows are never claimed automatically because retrying could duplicate a game command.

An operator may review the row's message, timestamps, attempt count, and `last_error`, then call `MessageScheduler.retryDeliveryUnknown('out:<id>')` to return it to `pending`. This action is explicit; restart and connection recovery do not requeue it.

## Logs

Chatter logging is split into continuously appended scope files:

- `CHAT.log` contains important system failures and recovery outcomes.
- `CHAT-CONN.log` contains connection states, generations, reconnects, PING/PONG health, and runtime timer gaps.
- `CHAT-MSG.log` contains structured incoming and outgoing message audit records and delivery outcomes.

Connection diagnostics are written to `network.log` and `network.jsonl`. Their file level is controlled by `NETWORK_LOG_LEVEL` and defaults to `TRACE`; routine network traffic is intentionally hidden from standard output. Network errors are also mirrored to standard error.

Chat content is written only to `chat-audit.jsonl`. It is never emitted to operational scope files, standard output, or standard error.

Connection logs include application and transport states, generation, state duration, close code/reason/cleanliness, reconnect attempt and schedule, last inbound/PONG activity, RTT, acknowledgement-failure count, and recovery context. Credentials, raw IRC tags, and raw IRC `PASS` commands must never be logged.
