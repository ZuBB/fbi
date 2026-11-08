# Running the drill dispatcher

Drills under one player dispatcher per player drive the game, as described in the
[architecture proposal](drill-reconsideration/architecture-proposal.md). The legacy
automation (decider, permanent schedules, processor reactions, and one-time
maintenance plans) has been removed.

## Settings

Set these in the bot's env file and restart the bot process:

| Variable                      | Meaning                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `DISPATCHER_DRY_RUN`          | `true` records every dispatcher command as skipped instead of sending it. Defaults to `true` in development and `false` in production. |
| `DISPATCHER_REPLY_TIMEOUT_MS` | How long a command waits for its typed game reply. Default 30 000. The startup drill always waits three minutes.                       |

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
   Intelligence, Dailies and Banking, on every player. This happens once per boot, so one
   stopped by hand stays stopped until the bot restarts.
5. Blocking drills never start by themselves. One runs at a time per player, only when
   started from the overlay or the control websocket.

## Delivery modes

Each command is sent in one of three modes, taken from the step's request, then the
drill's `delivery`, then `report`:

| Mode          | When Twitch never confirms the command                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ensure`      | The scheduler resends it, holding the player's other commands; see [message scheduler](message-scheduler.md). Only a command still unconfirmed after that reaches the drill. |
| `best-effort` | The drill is not told; the run just waits the usual 15 s before it is asked again.                                                                                           |
| `report`      | The drill's `onResult` gets the `not-sent` or `uncertain` result and decides.                                                                                                |

Only Initial uses `ensure` so far.

## Controlling drills

The overlay panel picks a player, starts and stops its blocking drills, and sends
chat commands as that player. Background drills start by themselves, so it does not
list them; the Stage row still names one when no blocking drill is active. The
overlay speaks JSON over the control websocket
(`ws://<host>:<CONTROL_WS_PORT>/control`), which can also be used by hand, for
example to stop or restart a background drill:

```json
{ "type": "drills.snapshot" }
{ "type": "drills.start", "requestId": "r-001", "drillId": "guild-xp-mining", "playerId": "@gazdazubb" }
{ "type": "drills.stop", "requestId": "r-002", "drillId": "scouting" }
{ "type": "chat.command", "command": "інв", "playerId": "@gazdazubb" }
```

Without `playerId`, a message goes to the main player.

Stopping a blocking drill, or switching to another one, first brings the player
ashore: guild XP mining sends `стоп`, which ends a mine or meadow trip early, and
aggressive fishing sends `повернутись`. Both go out wherever the player is; where one
does not apply, the game refuses it or does not answer, and the drill stops anyway.
An unanswered command holds the stop until the reply timeout.

Every reply is a `drills.result` event, and a `drills.snapshot` event is broadcast
whenever the state changes. Reusing a `requestId` returns the first result instead of
acting again. Drill IDs: `aggressive-fishing`, `guild-xp-mining`, `sea-golem`
(blocking); `scouting`, `intelligence`, `dailies`, `banking`, `gardening`,
`expeditioning` (background). Gardening and expeditioning are placeholders:
listed, but rejected.

**Dailies** claims `бонус`, makes a `!бажання`, and takes the `дейлі` quest that
pays least, once per game day. The game day starts at midnight in Kyiv (23:00 in
Warsaw). Each task is due at 10:00 Warsaw time, or as soon as the drill runs later
that day; the rule lives per task in `drills/dailies/daily-schedule.ts`. Anything
already done that day, by the bot or by hand, is skipped. A task whose ask gets no
answer is asked again after 1, 2, 4… minutes, at most hourly. Each player gets its
own offers, posted without an addressee, so the drill takes from the list that
answered its own ask even when another player's list arrived after it.

**Banking** keeps one locked deposit (`вклад <сума> лок`, 5% for 10 hours) working
on every player:

1. It asks `вклад` when it knows nothing about the deposit, or when a reply did not
   say when the deposit matures.
2. With no deposit, it asks `баланс` (a balance older than a minute is asked
   again) and deposits the balance rounded down to a multiple of 50 000, at most
   500 000. Below 50 000 it deposits nothing and asks again half an hour later.
3. A minute after the deposit matures it sends `вклад забрати`. The minute covers
   the game showing time left in whole minutes.
4. The bank refuses a new deposit for two hours after a withdrawal. The drill
   waits that out, plus a minute, and starts again from step 2.

It reads the deposit from the player's latest bank reply, so deposits and
withdrawals typed by hand count too. A bank command that gets no reply, or one
the world cannot read, is asked again after 1, 2, 4… minutes, at most every half
hour. A refusal the cycle cannot act on fails the run, which then stays stopped
until the bot restarts or it is started again over the control websocket.

The bank works only ashore, and for now the drill does not expect to be at sea.
There the game refuses at once with "банк працює тільки на березі!", so the
command settles without holding the slot, and the run fails.

Manual `chat.command` messages take the same command slot as drills, so they never
interleave with drill commands.

## Sea golem

The guild raid on 🗿 Морський Голем. Start the `sea-golem` drill by hand on every
player that should fight, in any order. Like any switch, it first stops the player's
blocking drill.

1. In the mine or meadow it sends `стоп`; ashore it sends `виплисти`.
2. At sea the main player (`players.is_main`, gazdazubb) summons the boss with `рейд`.
   The game announces it to the whole guild, and the fight starts two minutes later.
   The other players wait for that announcement in chat.
3. Once the fight starts, every player attacks every 20 s, alternating `атака` and
   `!атака`. Twitch drops a message identical to the account's previous one within
   30 s, and the two texts differ. If the game ever refuses `!атака`, set
   `ATTACK_TEXTS` in `sea-golem.drill.ts` to one text: the scheduler then puts a
   filler between two identical attacks by itself.
4. When the guild wins (`🏆 … перемогли боса!`), every player sends `повернутись`.
   The run completes, and the blocking drill it replaced starts again. A drill that
   was stopped by hand before the raid stays stopped.

A player gives up after waiting five minutes with no summons, or right away if the
game refuses the summons ("потрібно мінімум 3 учасники для рейду"). It comes back
ashore and finishes. The game allows two raids a day; its answer to a third summons
is not known, so the main player asks at most twice per run.

Only one raid has been recorded (2026-10-31, won in 12½ minutes), so nobody knows
how long a raid boss stays. The world assumes it leaves 15 minutes after the fight
starts, as sea bosses do (`guild-raid-reader.ts`). A broadcast for that, once seen,
should end the raid there instead.

## Playing by hand on a bot account

Messages typed on the bot's own account are recorded. If one looks like a game
command and lands between a dispatcher command and its reply, that command's result
is `ambiguous`. Initial then fails; other drills look at the world again and carry on.

## Not done yet

- One-time schedules and stop targets (M4).
- Per-account Twitch connections for team players (M5); see the
  [multi-player plan](multi-player.plan.md).
