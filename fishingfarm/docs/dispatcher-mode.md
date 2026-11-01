# Running the drill dispatcher

Drills under one player dispatcher per player drive the game, as described in the
[architecture proposal](drill-reconsideration/architecture-proposal.md). The legacy
automation (decider, permanent schedules, processor reactions, and one-time
maintenance plans) has been removed.

## Settings

Set these in the bot's env file and restart the bot process:

| Variable | Meaning |
| --- | --- |
| `DISPATCHER_DRY_RUN` | `true` records every dispatcher command as skipped instead of sending it. Defaults to `true` in development and `false` in production. |
| `DISPATCHER_REPLY_TIMEOUT_MS` | How long a command waits for its typed game reply. Default 30 000. The startup drill always waits three minutes. |

`SKIP_COMMAND_SENDING_COMMANDS` still applies on top of the dry run.

Run `bun run db:migrate` first. The migration that removed legacy automation cancels
its unsent commands and drops its tables.

## What happens on start

1. Unsent dispatcher commands from a previous process are cancelled; one still waiting
   for a resend is left `delivery_unknown`, since it may have landed.
2. The dispatcher waits up to 30 s for the incoming chat backlog to drain, so replies
   to commands sent before the restart settle first.
3. **Initial** runs: it always sails to probe the location, returns only if that probe
   left the shore, then asks for profile and inventory. Its commands are sent in
   `ensure` mode, so one Twitch never confirms is resent up to three times first. Any
   reply still missing after that, or refused, fails startup, which blocks all other
   drills until the bot restarts.
4. Once Initial succeeds, drills that were active before the restart resume, and every
   implemented background drill that is not active starts by itself: today Scouting,
   Intelligence, Dailies and Fish seeding, on every player. This happens once per
   boot, so one stopped by hand stays stopped until the bot restarts.
5. Blocking drills never start by themselves. One runs at a time per player, only when
   started from the overlay or the control websocket.

## Delivery modes

Each command is sent in one of three modes, taken from the step's request, then the
drill's `delivery`, then `report`:

| Mode | When Twitch never confirms the command |
| --- | --- |
| `ensure` | The scheduler resends it, holding the player's other commands; see [message scheduler](message-scheduler.md). Only a command still unconfirmed after that reaches the drill. |
| `best-effort` | The drill is not told; the run just waits the usual 15 s before it is asked again. |
| `report` | The drill's `onResult` gets the `not-sent` or `uncertain` result and decides. |

Only Initial uses `ensure` so far.

## Controlling drills

The overlay panel picks a player, starts and stops its drills, and sends chat
commands as that player. It speaks JSON over the control websocket
(`ws://<host>:<CONTROL_WS_PORT>/control`), which can also be used by hand:

```json
{ "type": "drills.snapshot" }
{ "type": "drills.start", "requestId": "r-001", "drillId": "guild-xp-mining", "playerId": "@gazdazubb" }
{ "type": "drills.stop", "requestId": "r-002", "drillId": "scouting" }
{ "type": "chat.command", "command": "інв", "playerId": "@gazdazubb" }
```

Without `playerId`, a message goes to the main player.

Every reply is a `drills.result` event, and a `drills.snapshot` event is broadcast
whenever the state changes. Reusing a `requestId` returns the first result instead of
acting again. Drill IDs: `aggressive-fishing`, `guild-xp-mining` (blocking);
`scouting`, `intelligence`, `dailies`, `fish-seeding`, `gardening`, `banking`,
`expeditioning` (background). Gardening, banking and expeditioning are placeholders:
listed, but rejected.

**Fish seeding** is temporary. Once per player it asks `досягнення`, then
`акваріум`, and the processor turns the replies into estimated catch counts in
`fish_catches`. The first aquarium kind gets the fishing tier minus one per other
kind; every other kind gets 1, and the rows carry the cutoff time in `notes`.
A short collection is listed in the aquarium summary itself; a longer one follows
in numbered parts that name no player, so players ask for the aquarium five
seconds apart, in dispatcher order, counted from each run's start. A seeded
player's run ends at once. Live catches are counted whether or not this drill
ever runs.

**Dailies** claims `бонус`, makes a `!бажання`, and takes the `дейлі` quest that
pays least, once per game day. The game day starts at midnight in Kyiv (23:00 in
Warsaw). Each task is due at 10:00 Warsaw time, or as soon as the drill runs later
that day; the rule lives per task in `drills/dailies/daily-schedule.ts`. Anything
already done that day, by the bot or by hand, is skipped. A task whose ask gets no
answer is asked again after 1, 2, 4… minutes, at most hourly. Each player gets its
own offers, posted without an addressee, so the drill takes from the list that
answered its own ask even when another player's list arrived after it.

Manual `chat.command` messages take the same command slot as drills, so they never
interleave with drill commands.

## Playing by hand on a bot account

Messages typed on the bot's own account are recorded. If one looks like a game
command and lands between a dispatcher command and its reply, that command's result
is `ambiguous`. Initial then fails; other drills look at the world again and carry on.

## Not done yet

- One-time schedules and stop targets (M4).
- Per-account Twitch connections for team players (M5); see the
  [multi-player plan](multi-player.plan.md).
