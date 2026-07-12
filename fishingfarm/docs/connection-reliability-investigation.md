# Twitch IRC connection reliability investigation

Date: 2026-07-12

## Scope

This investigation covers:

- the connection, reconnection, error-handling, and logging code in `fishingfarm`;
- the corresponding WebSocket and IRC transport code in `tmi-v2`;
- the overnight runtime evidence in `main/logs2`;
- relevant Twitch IRC and WebSocket behavior.

The scheduling issue is outside the main scope, except where timer gaps help explain connection recovery.

## Executive summary

The main failure mode is a half-open WebSocket. The application still considers IRC connected, but traffic no longer flows. Recovery currently depends on Bun, the operating system, or TCP eventually noticing the dead connection.

The transport contains a clear defect: it defines a 15-second client ping interval and a 10-second ping timeout, and implements `ping()`, but never starts the interval. As a result, its intended liveness detector is inactive.

The logs repeatedly show this sequence:

1. The connection was previously joined and considered ready.
2. Scheduled sends begin timing out while waiting for IRC `USERSTATE` acknowledgements.
3. The application continues trying to send through the same socket.
4. Between 9 and 53 seconds later, the runtime finally reports WebSocket close code `1006`.
5. Reconnection normally succeeds in approximately two seconds.

One incident took approximately 17 minutes to recover. The reconnect code did not request such a delay, and periodic processor statistics also disappeared during that period. This points to process/container/host suspension, severe resource starvation, or event-loop blockage rather than intentional reconnect backoff.

## Evidence from the logs

Representative incidents:

| First send failure | Close detected | Detection delay | Connection ready again |
|---|---:|---:|---:|
| 00:22:36 | 00:23:27 | 51s | 00:23:30 |
| 01:13:51 | 01:14:19 | 28s | 01:31:37 |
| 02:05:58 | 02:06:51 | 53s | 02:06:54 |
| 05:07:57 | 05:08:31 | 34s | 05:08:33 |
| 07:05:51 | 07:06:00 | 9s | 07:06:03 |

The send errors are consistently:

```text
Did not receive command in time (Command: USERSTATE, Waited: 1000ms)
```

This means writing to the local WebSocket did not necessarily fail. Instead, the expected IRC-level acknowledgement never returned. That is strong evidence that the connection was unresponsive or half-open.

The socket later closes with code `1006` and reason `Connection ended`. Code `1006` means an abnormal closure without a proper WebSocket close frame. It does not identify whether the underlying cause was Twitch, local networking, Docker networking, host suspension, NAT expiry, or Bun.

Reference: [MDN WebSocket close codes](https://developer.mozilla.org/en-US/docs/Web/API/CloseEvent/code).

### The 17-minute incident

At 01:14:19, the library announced a reconnect with a one-second wait. The next IRC connection was not reported until 01:31:36.

The backoff implementation does not produce a 17-minute first-attempt delay. Periodic processor statistics also disappear around this period. The most likely explanation is that timers were not executing because the process, container, or host was suspended or severely starved.

Once execution or connectivity resumed, the connection completed and the join handler cleared the application watchdog. This can prevent the watchdog from producing a diagnostic even when a very large wall-clock gap occurred.

This is an inference from the available evidence, not a confirmed environmental root cause.

## Transport-library findings

### 1. Keepalive is never started — critical

`tmi-v2/src/Client.ts` declares:

- `pingIntervalSeconds: 15`;
- `pingTimeoutSeconds: 10`;
- a `ping()` method that reconnects after timeout.

No code starts `keepalive.pingInterval` or periodically invokes `ping()`.

Twitch sends IRC `PING` and requires the client to return `PONG`; the library correctly implements that direction. However, relying only on server-originated pings does not reliably detect a broken downstream path or half-open local socket.

Recommended change:

- Start a periodic client-originated IRC `PING` after IRC authentication succeeds.
- Permit at most one outstanding ping.
- Reconnect when its matching `PONG` does not arrive before the deadline.
- Clear the ping interval and timeout on close, reconnect, authentication failure, and explicit shutdown.
- Prefer activity-aware probing: reset an inactivity deadline whenever any valid IRC line arrives, and send a probe after a quiet interval.

Reference: [Twitch IRC concepts and keepalive](https://dev.twitch.tv/docs/chat/irc).

### 2. No connection or authentication handshake timeout — critical

`connect()` constructs a WebSocket, but the transport has no deadline for:

- WebSocket opening;
- asynchronous token retrieval;
- IRC authentication;
- receiving numeric `376`;
- joining configured channels.

A socket can stay indefinitely in `CONNECTING`, raw-WebSocket-open, or IRC-not-authenticated state.

The application supplies a 60-second join watchdog, but this should also be bounded inside the reusable transport.

Recommended deadlines:

- WebSocket open: approximately 10–15 seconds;
- token retrieval: independently bounded by the token provider;
- IRC authentication/`376`: approximately 10–15 seconds;
- channel join: configurable, with a specific timeout error/event.

On expiry, the transport should close that connection attempt and enter reconnect backoff.

### 3. `reconnect()` resolves before the client is reconnected

`performReconnect()` resolves immediately after calling `connect()`. It does not wait for WebSocket open, IRC authentication, or channel restoration.

This makes the API difficult to reason about and prevents callers from reliably awaiting recovery.

Recommended change:

- Either define/rename the operation as `scheduleReconnect()`, or
- resolve it only after IRC authentication succeeds;
- optionally expose separate `connecting`, `socketOpen`, `authenticated`, `joining`, and `ready` states/events.

### 4. Reconnect attempts reset too early

`onSocketOpen()` resets `reconnectAttempts` when the raw WebSocket opens.

A server can accept WebSocket connections while token acquisition, IRC authentication, or joining repeatedly fails. Resetting at raw socket open defeats exponential backoff in those cases.

Reset the counter after successful IRC authentication, after required channels join, or after a minimum stable period.

### 5. Async stale-socket race during authentication

The socket identity is checked before `onSocketOpen()` begins, but `onSocketOpen()` awaits the token provider. After that await, it sends IRC commands through `this.socket`, which may already refer to a replacement socket.

Possible sequence:

1. Socket A opens and starts awaiting a token.
2. Recovery replaces A with socket B.
3. A's token promise resolves.
4. A's handler sends authentication commands through B.

Recommended change:

- Pass the socket or connection generation into `onSocketOpen()`.
- Recheck that it is current after every awaited operation.
- Send through the captured socket only while it remains current.
- Catch token-provider rejections and route them into a typed authentication/reconnect failure.

### 6. Authentication failures silently stop recovery

For an untagged IRC `NOTICE`, `handleNOTICE()` calls `close()`. This sets `wasCloseCalled = true`, suppressing automatic reconnect.

For `Login authentication failed`, it emits no error. For improperly formatted auth, it emits an error but still converts the server-driven failure into an intentional close.

Recommended change:

- Emit a typed `AuthenticationError` containing the sanitized server message.
- Distinguish permanent configuration failures from refreshable credential failures.
- Allow the consumer to refresh credentials and reconnect.
- Do not represent a server-driven authentication failure as intentional user shutdown.
- Correct the `Catatrophic` typo.

### 7. Pending command waits survive socket closure

`waitForCommand()` installs listeners and waits until its timeout. Closing or replacing the socket does not immediately reject requests associated with that connection.

This produces delayed and misleading errors such as `USERSTATE timed out` when the more precise cause is `connection closed`.

Recommended change:

- Associate waits with a socket or connection generation.
- Reject them immediately with `ConnectionClosedError` when that connection ends.
- Include the close code and reason as the error cause.
- Remove all related listeners during teardown.

### 8. One-second send acknowledgement timeout is too aggressive

The default command wait is derived from twice the last measured ping latency, with a minimum of one second. Because client ping never runs, latency remains undefined and sends use exactly one second.

Even with working ping, `2 × RTT` with a one-second minimum leaves little allowance for Twitch processing time or temporary event-loop latency.

Recommended change:

- Use a more tolerant default, such as 3–5 seconds.
- Base it on smoothed RTT plus a margin rather than one sample.
- Keep the maximum bounded.
- Treat timeout as evidence of degraded connection health, not proof that Twitch did not accept the message.

The last distinction is important: retrying an acknowledgement timeout may duplicate commands if Twitch received the original message but its acknowledgement was lost.

### 9. Backoff lacks jitter and stable-connection semantics

The reconnect delay is exponentially increased and capped, which is useful, but it lacks random jitter. Multiple instances may reconnect in lockstep after a shared outage.

Recommended change:

- Use exponential backoff with full or equal jitter.
- Reset it only after a genuinely successful or stable connection.
- Expose the attempt count and next-attempt timestamp.
- Continue indefinitely for ordinary transient network failures, while treating permanent authentication/configuration failures separately.

### 10. IRC parsing and handlers may throw through WebSocket callbacks

`onSocketMessage()`, parsing, IRC handlers, and `handlePONG()` can throw. These errors are not caught at the WebSocket callback boundary.

Recommended change:

- Catch parsing/handler errors for each incoming IRC line.
- Emit a typed protocol error with a sanitized command/line context.
- Decide explicitly which protocol errors require reconnecting.
- Prevent callback exceptions from becoming unhandled runtime failures.

## Application findings

### 1. `ircConnected` means "joined previously," not "currently healthy"

The flag becomes true on channel join and remains true until part, close, or `reconnecting`. A half-open socket can therefore remain send-enabled.

Recommended change:

Use explicit connection state:

```text
disconnected -> connecting -> authenticating -> joining -> ready
                                      \-> degraded
```

The sender should operate only in `ready`.

Track at least:

- connection generation/ID;
- last valid IRC message received;
- last successful PONG;
- last successful send acknowledgement;
- current-state start time.

### 2. Send failures do not affect connection health

Repeated `USERSTATE` timeouts are logged and returned to the scheduler but do not trigger a health probe or reconnect. This allows repeated retries through a known-unresponsive socket.

Recommended policy:

- First acknowledgement timeout: mark the connection suspect and issue an immediate health probe.
- A consecutive timeout or failed probe: reconnect.
- Do not reconnect for explicit Twitch message-drop notices or message validation errors.
- Apply a circuit breaker so a large outgoing queue does not produce repeated equivalent failures.

### 3. The watchdog deadline is repeatedly extended

Both `reconnecting` and `close` call `scheduleReconnectWatchdog()`, which clears and restarts the existing timer. Additional lifecycle events can postpone recovery.

Recommended change:

- Record one `recoveryStartedAt` per recovery episode.
- Do not extend the recovery deadline on subsequent close/reconnecting events.
- Cancel it only after reaching `ready`.
- Use a separate deadline for each individual connection handshake.

### 4. Client restart is not single-flight

`restartClient()` has no in-progress guard. A watchdog, restart timer, or health check can invoke it concurrently.

Add a single-flight restart promise or connection-generation controller. Events from an old client must not affect the new connection.

### 5. Restart error handling catches mostly synchronous failures

`nextClient.connect()` normally constructs a socket and returns. Most meaningful failures occur asynchronously, so the surrounding `try/catch` provides little protection.

Drive recovery through an awaited readiness operation with a bounded timeout.

### 6. The sender can outlive the client generation it started with

`runSender()` calls `client.say()` and awaits it. During that wait, recovery can replace the shared client.

Capture the connection generation before sending and verify it afterward. Transport results should distinguish:

- definitely sent;
- definitely rejected/dropped;
- delivery status unknown because the connection was lost.

An unknown result should not automatically be retried as if nothing was transmitted.

## Logging and observability improvements

Add structured connection fields consistently:

- connection ID/generation;
- lifecycle state;
- socket URL;
- close code, reason, and `wasClean`;
- reconnect attempt and scheduled timestamp;
- duration in each state;
- last inbound IRC timestamp and command;
- last ping, pong, and measured RTT;
- seconds since inbound activity;
- token retrieval and authentication duration, without credential content;
- joined channel count;
- consecutive send acknowledgement failures;
- runtime and version;
- process uptime and event-loop delay.

The application currently logs the raw WebSocket error `Event`. Such objects often have little enumerable information. Extract known fields explicitly and use object inspection only as supplementary context.

Log selected IRC control messages at debug level:

- `PING` and `PONG`;
- `RECONNECT`;
- authentication notices;
- numeric welcome/authentication completion;
- joins and parts.

Never log `PASS`, access tokens, or refresh tokens.

For event-loop monitoring, record wall-clock and monotonic timer gaps. A resume event should create an explicit diagnostic such as:

```text
runtime timer gap detected: expected 15s, observed 1037s
```

This would distinguish an ordinary network outage from process/container/host suspension.

## Recommended implementation order

1. Transport: activate and correctly tear down keepalive.
2. Transport: add WebSocket-open, authentication, and join deadlines.
3. Transport: reject pending waits when their socket closes.
4. Transport: fix authentication-failure reporting and recovery.
5. Transport: protect async socket handlers from stale-socket races.
6. Application: reconnect after consecutive acknowledgement timeouts or a failed probe.
7. Application: replace `ircConnected` with explicit readiness state and connection generation.
8. Application: make restart single-flight and use a non-extending recovery deadline.
9. Both: improve lifecycle, ping, authentication, and timer-gap logging.
10. Tests: simulate half-open sockets, stalled handshakes, token delays, stale callbacks, host timer gaps, and uncertain sends.

## Suggested tests

Transport tests should cover:

- a socket that stays `OPEN` but never returns a PONG;
- WebSocket open timeout;
- token provider that hangs or rejects;
- IRC authentication timeout after raw WebSocket open;
- channel join timeout;
- repeated raw opens followed by authentication failure preserving backoff;
- stale socket token resolution after a replacement connection is installed;
- pending `say()` rejection immediately on socket close;
- simultaneous reconnect requests coalescing into one recovery operation;
- explicit close cancelling reconnect without generating an unhandled rejection;
- jitter staying within its expected range;
- authentication notice producing a typed error.

Application tests should cover:

- consecutive `USERSTATE` timeouts causing a single health probe and reconnect;
- a send timeout followed by a successful probe returning the client to ready;
- repeated close/reconnect events not extending the overall recovery deadline;
- simultaneous watchdog and health-check recovery remaining single-flight;
- an old client's events being ignored after generation replacement;
- uncertain send outcome not being treated as definitely unsent;
- a large wall-clock timer gap producing a suspension diagnostic.

## Conclusion

The ordinary outages are primarily failures to detect a dead connection promptly, not failures of the basic reconnect-after-close path. The transport's intended client-side keepalive is implemented but never activated.

The exceptional 17-minute outage probably also involved process/container/host suspension or extreme event-loop starvation. The evidence does not support a 17-minute library backoff, but the current logs cannot prove the exact environmental cause. Timer-gap and explicit connection-state telemetry should make the next occurrence diagnosable.
