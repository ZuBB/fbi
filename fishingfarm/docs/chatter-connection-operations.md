# Chatter connection operations

## One connection per player

The twitch runtime opens one chat connection for each enabled player, each with its own token
service, recovery, and sender. Only the main player's connection forwards chat to the processor
and writes the transcript; the others join the channel too but only count what they receive as
activity. A failing or suspended connection affects only its own player. Players are read at
startup, so restart the twitch runtime after adding or enabling one.

## State and recovery

The application sends in `ready` and `degraded`, both of which require the active transport generation to be joined to the configured channel. Transport setup maps through `connecting`, `authenticating`, and `joining`. A questionable acknowledgement enters `degraded`, which keeps sending because a missed confirmation is usually Twitch dropping one message; two in a row, socket loss, or stale health enter `recovering`.

`say()` waits at least 5 s for Twitch's USERSTATE confirmation (`commandTimeoutMinMs`), longer when the measured round trip is slow.

All recovery triggers share one operation: it replaces the client, on the next microtask after the event that reported the failure, and never reconnects it in place. Under Bun, `WebSocket.close()` fires `close` synchronously, so the library's own reconnect of an open socket schedules a second reconnect timer that `close()` cannot cancel; a replaced client is therefore retired (listeners disposed, closed, and its `connect()` disabled) so a late timer cannot reopen it. A replacement that fails before joining (its own reconnect, a throwing `connect()`, or the non-extending 60-second recovery deadline) is retired and retried after a delay that starts at one second and doubles with each consecutive failed start up to 30 seconds, resetting once a client joins; other requests made while it starts are ignored. Transport phase deadlines remain owned by `@tmi.js/chat`.

Runtime timer-gap warnings compare wall and monotonic elapsed time. A large wall gap alongside missing periodic work indicates host, container, or process suspension rather than a requested reconnect delay.

## Credentials

One token service per account refreshes the token; chat and the token manager share it, so only
one refresh is in flight. The token is validated with Twitch at startup and hourly. Failed
refreshes back off from 30 seconds up to 15 minutes, and Twitch's error message is logged.

When Twitch rejects the refresh token (`Invalid refresh token`), the credential row is marked
`needs_reauth` and no further refreshes are attempted. A `Login authentication failed` on IRC
forces one refresh; a second failure within five minutes also marks the row `needs_reauth`. In
that state chat is suspended rather than reconnecting, and the runtime keeps running. Chat
reconnects by itself within a minute of the account being re-authorized, which writes a new
grant and clears the state.

## Uncertain delivery

If `say()` may have written a command but acknowledgement is lost, the scheduler records `delivery_unknown`. These rows are never claimed automatically because retrying could duplicate a game command.

The exception is an `ensure`-mode command: it is resent with the same text while Twitch's 30 s duplicate window still covers the first attempt, and nothing else from that account goes out in between. A landed original makes the resend come back as `msg_duplicate`, which counts as delivered, so the game never gets the command twice. See the [message scheduler](message-scheduler.md).

An operator may review the row's message, timestamps, attempt count, and `last_error`, then call `MessageScheduler.retryDeliveryUnknown('out:<id>')` to return it to `pending`. This action is explicit; restart and connection recovery do not requeue it. Outbox retention removes such rows a week after they were queued.

## Logs

Chatter logging is split into continuously appended scope files:

- `CHAT.log` contains important system failures and recovery outcomes.
- `CHAT-CONN.log` contains connection states, generations, reconnects, PING/PONG health, and runtime timer gaps.
- `CHAT-MSG.log` contains structured incoming and outgoing message audit records and delivery outcomes.

Connection diagnostics are written to the weekly `twitch.log` application log under the `system`
scope. The fixed application log level is `INFO`.

Observed Twitch messages are written in a natural, human-readable form to the weekly `chat.log`
transcript. Chat delivery lifecycle auditing is not recorded separately.

Connection logs include application and transport states, generation, state duration, close code/reason/cleanliness, reconnect attempt and schedule, last inbound/PONG activity, RTT, acknowledgement-failure count, and recovery context. Credentials, raw IRC tags, and raw IRC `PASS` commands must never be logged.
