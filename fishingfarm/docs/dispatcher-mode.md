# Running the drill dispatcher

The bot has two automation modes. `AUTOMATION_MODE=legacy` (the default) keeps the
decider, permanent schedules, and processor reactions. `AUTOMATION_MODE=dispatcher`
replaces them with drills under one player dispatcher per player, as described in the
[architecture proposal](drill-reconsideration/architecture-proposal.md). Only one mode
runs at a time; there is no adapter between them.

## Turning it on

Set these in the bot's env file and restart the bot process:

| Variable | Meaning |
| --- | --- |
| `AUTOMATION_MODE` | `legacy` or `dispatcher`. Read once at bot startup. |
| `DISPATCHER_DRY_RUN` | `true` records every dispatcher command as skipped instead of sending it. Defaults to `true` in development and `false` in production. |
| `DISPATCHER_REPLY_TIMEOUT_MS` | How long a command waits for its typed game reply. Default 30 000. The startup drill always waits three minutes. |

`SKIP_COMMAND_SENDING_COMMANDS` still applies on top of the dry run.

Run `bun run db:migrate` first. The twitch process needs a restart too, because the
outbox gained expiry and duplicate handling.

## What happens on start

1. Legacy automation is retired: the hourly weather, continuous scout and fishing,
   water recovery, and pending scout relocations are marked completed, and their
   pending outbox rows are cancelled. They are completed, not cancelled, so legacy
   mode can recreate them later. Manual, emergency, and maintenance rows are kept.
2. Unsent dispatcher commands from a previous process are cancelled.
3. The dispatcher waits up to 30 s for the incoming chat backlog to drain, so replies
   to commands sent before the restart settle first.
4. **Initial** runs: it always sails to probe the location, returns only if that probe
   left the shore, then asks for weather, buffs, boat, profile, and inventory. Any
   unanswered or refused reply fails startup, which blocks all other drills until the
   bot restarts.
5. On the first successful startup for a player, the dispatcher adopts the
   background part of what legacy did: **Scouting** and **Intelligence**. Later
   stops are remembered.
6. Two minutes after Initial succeeds, a player without a blocking drill gets the
   fallback, **Guild XP mining** (`player_settings.fallback_drill_id`). Any blocking
   drill seen during that boot, chosen during startup or resumed from before the
   restart, disables the fallback until the next boot, even if it is stopped later.
   **Aggressive fishing** runs only when started by hand.

## Controlling drills

Until the overlay has a drill panel, send JSON over the control websocket
(`ws://<host>:<CONTROL_WS_PORT>/control`):

```json
{ "type": "drills.snapshot" }
{ "type": "drills.start", "requestId": "r-001", "drillId": "guild-xp-mining" }
{ "type": "drills.stop", "requestId": "r-002", "drillId": "scouting" }
{ "type": "chat.command", "command": "інв" }
```

Every reply is a `drills.result` event, and a `drills.snapshot` event is broadcast
whenever the state changes. Reusing a `requestId` returns the first result instead of
acting again. Drill IDs: `aggressive-fishing`, `guild-xp-mining` (blocking);
`scouting`, `intelligence`, `gardening`, `banking`, `expeditioning` (background).
Expeditioning is listed but rejected.

Manual `chat.command` messages take the same command slot as drills, so they never
interleave with drill commands.

## Playing by hand on a bot account

Messages typed on the bot's own account are recorded. If one looks like a game
command and lands between a dispatcher command and its reply, that command's result
is `ambiguous`. Initial then fails; other drills look at the world again and carry on.

## Going back

Set `AUTOMATION_MODE=legacy` and restart the bot. Legacy recreates its schedules on
start. Drill runs stay in the database and resume when dispatcher mode returns.

## Not done yet

- The overlay drill panel (milestone M3 UI).
- One-time schedules, stop targets, choosing the fallback drill from the overlay,
  and importing a maintenance plan as a drill (M4). Maintenance plans imported with
  `maintenance:schedule` still run on the timed lane and will interleave with drills.
- Per-account Twitch connections for team players (M5). A second player can already
  be registered and dispatched, but only the configured sender account can send.
- Deleting the legacy code (M2), which should wait until dispatcher mode has run in
  production.
