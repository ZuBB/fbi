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
   Intelligence, Dailies, Sea boss and Banking, on every player. This happens once
   per boot, so one stopped by hand stays stopped until the bot restarts.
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
list them; the Stage row still names one when no blocking drill is active.
Expeditioning is the exception: it takes start options, so it starts only by hand,
from a block of its own under the drill row (see [Expeditioning](#expeditioning)).
The overlay speaks JSON over the control websocket
(`ws://<host>:<CONTROL_WS_PORT>/control`), which can also be used by hand, for
example to stop or restart a background drill:

```json
{ "type": "drills.snapshot" }
{ "type": "drills.start", "requestId": "r-001", "drillId": "guild-xp-mining", "playerId": "@gazdazubb" }
{ "type": "drills.stop", "requestId": "r-002", "drillId": "scouting" }
{ "type": "drills.start", "requestId": "r-003", "drillId": "expeditioning", "playerId": "@linenmornings", "options": { "expedition": null, "until": { "kind": "next-level" } } }
{ "type": "chat.command", "command": "інв", "playerId": "@gazdazubb" }
```

Without `playerId`, a message goes to the main player.

Stopping a blocking drill, or switching to another one, first brings the player
ashore: guild XP mining, active mining and active gathering send `стоп`, which ends
a mine or meadow trip early, and aggressive fishing sends `повернутись`. Each goes
out wherever the player is; where one does not apply, the game refuses it or does
not answer, and the drill stops anyway.
An unanswered command holds the stop until the reply timeout.

Every reply is a `drills.result` event, and a `drills.snapshot` event is broadcast
whenever the state changes. Reusing a `requestId` returns the first result instead of
acting again. Drill IDs: `aggressive-fishing`, `guild-xp-mining`, `active-mining`,
`active-gathering`, `sea-golem` (blocking); `scouting`, `intelligence`, `dailies`,
`sea-boss`, `banking`, `gardening`, `expeditioning`, `equipment-bump`, `boat-bump`
(background). Gardening, equipment bump and boat bump are placeholders: listed, but
rejected. `options` goes only to a drill that takes them (`Drill.configure`), which
checks them and refuses the start with the reason; any other drill refuses options.
The options are part of the request, so a reused `requestId` with other options is
refused.

The dispatcher logs every new decision of a run (its step kind, reason, command and
deadline, though not a new deadline for the same decision) and every result a run
is handed (`dispatcher/run-log.ts`). Drills cannot log; this is their log.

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

The bank works only ashore, so banking is a [shore errand](#shore-errands). At sea,
or on a trip, it sends nothing, not even `баланс`, and shows "waiting for the
shore". At any landing it does its bank work before the blocking drill takes the
player away again. It never brings the player back by itself. If the game still
answers "банк працює тільки на березі!", that counts as a miss, not a failure.

### Expeditioning

From level 10 an unseen teammate can be sent on expeditions; levels 11 to 15 and
the extended prestige need what it brings back. The `expeditioning` drill keeps it
going. It is started by hand with two options:

- **Expedition**: `null` (Auto) or an id: `jungle`, `caves`, `ruins`, `volcano`,
  `abyss`. Auto takes the first open expedition, in the order they open, whose
  loot holds a good the next level lacks; with nothing lacking, the highest open
  one. Auto never picks the abyss: its argument is a guess. A named expedition
  always runs, even when it brings none of what this player lacks, since one
  player may collect for another.
- **Until**: `next-level` (the next level's goods are in the inventory), `count`
  with a `count` (that many expeditions this run launched are collected), or
  `stopped`. Without options the drill runs Auto until the next level.

The loop, first match wins:

1. After a command brought no usable answer: wait 1, 2, 4… minutes, at most 30.
2. Profile unknown, or older than a level-up or a prestige: `профіль`. Below level
   10, a named expedition not open yet, or `next-level` with nothing to compare
   against (level 15, or an extended prestige without a `!рівень` typed by hand
   for the next level): fail with the reason.
3. Nothing known about the expedition, or a launch that may have gone out:
   `!експедиція статус`.
4. Out: wait until it is back (launch plus duration, or the status's time left,
   plus a minute; the game sends no notice).
5. Back: collect it wherever the player is, at sea and on a trip too. First `інв`
   unless the room was read in the last 2 minutes and nothing was sold since. With
   fewer than 10 free, sell the biggest stack of mine, meadow or seed goods, or the
   player's own extended prestige goods (`продати <назва> <кількість>`), as many as
   it takes. Never artifacts, vegetables, rare finds, manor goods, anything the
   next level needs, or anything the market refused before. With nothing to sell,
   wait half an hour and read the room again; the loot waits in the game.
6. `інв` after a harvest, so the goal and the choice see the loot.
7. Goal reached: done.
8. Cooldown (30 minutes from the harvest, plus a minute): wait.
9. Launch `!експедиція <Назва>` as an urgent [shore errand](#shore-errands): at sea
   the player is brought back for it.

Every expedition command goes out with `!`, and a launch names the expedition in
the letter case the game lists it (`!експедиція Руїни`); the game does not
recognise it otherwise. A launch during a mine or meadow trip gets
`ти зараз зайнятий! 🗺️`, which counts as a miss.

Every wait reason carries the progress ("2 of 5 collected") and any harvest lost to
a full inventory ("1 haul lost to a full inventory"), which should never happen.
`невідома локація` and `потрібен N рівень` fail the run.

Inventories with many kinds come back as icons only (`💎2 🪨5`). An icon several
goods share stays unknown there, so a `💎` jungle crystal is not counted until a
named inventory shows it.

Manual `chat.command` messages take the same command slot as drills, so they never
interleave with drill commands.

## Active mining and active gathering

Two blocking drills that keep the player away on two-hour trips and sell what the
trip mints while the player is still there: `active-mining` goes to the mine with
`копати 120`, `active-gathering` to the meadow with `збирати 120`. A trip puts goods
into the inventory as it goes; "повернувся з шахти! …" and "повернувся з галявини!
…" only sum them up. Both are built from one module, `drills/active-trip/`; the two
drill files only name the command, the place, the regular goods' category and the
tool.

1. Before the loop it sends `повернутись` if the player is at sea, and lets a mine
   or meadow trip already under way finish.
2. It waits out the tool's rest (the shovel or the sickle, five minutes after a
   return), sends `копати 120` or `збирати 120`, and notes the inventory with
   `інв`. When the world does not know the player's profile, it asks `профіль` once
   first.
3. While the player is away, three groups of goods are sold, each on its own clock
   counted from the start of the trip. A round asks `інв` and sells, item by item,
   whatever of its group the inventory holds beyond the note:
   - every 11 minutes, the goods of the player's own extended prestige level (`✦N`
     in the profile; none below extended prestige);
   - every 16 minutes, the trip's regular goods: category `mine` (Кремінь and
     Черв'як) for mining, category `meadow` (Ромашка, Гриб, Ягоди, Полин, Лаванда
     and Лотос) for gathering;
   - every 31 minutes, seeds (category `seed`: all seven kinds).
4. Once the player is back, it casts once with `р`, waiting for the rod if it is
   still resting. A "not yet" answer is cast again; any other answer counts. Then
   each group gets a closing round: regular, seeds, then extended, and the loop
   starts again from step 2.

Everything outside these groups is never sold, and nothing is kept back: manor
resources such as дерево and чотирилисник go to the house, never to the inventory.
The drills name no goods: the goods catalog says which group a good is in.

- `goods_catalog.category` holds every good's kind: `mine`, `meadow`, `seed`,
  `vegetable`, `extended-prestige`, `extra-rare`, `manor` or `other`. The regular
  goods are listed in `CATALOG_GOODS` (`shared/protocol/goods-catalog.ts`), and
  `db:migrate` writes their title, icon and category into the catalog on every run.
- `goods_catalog.ep_level` says which extended prestige level mints a good. Each
  level mints its own goods instead of the previous level's, so these are data:
  `db:migrate` tags level 1's Коралова ягода, Пальмова олія, Тропічна сіль and
  Екзотичний мох while they have no category, and nothing adds later levels' goods
  yet. Goods of an older level
  are never sold. Expedition finds and the other goods still in
  `goods_catalog_candidates` have no category yet.

A count that drops below the note (goods used by hand) lowers the note, so later
gains still sell. A sale the game never answers stays above the note, so the next
round of its group sells it again. An item the market calls unknown is kept from then
on. A late round does not make the next ones bunch up: each group's next round is the
next point on its own clock.

At sea in the middle of the loop the drill stops with an alarm, like guild XP mining.
Stopping it sends `стоп`, which ends the trip early with half the haul, and leaves
whatever is still unsold in the inventory. Selling first is planned in
[sell before stop](sell-before-stop.plan.md). The game does not let a player with a full
inventory into the mine or the meadow; for now the drills take the inventory to have
room.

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

## Shore errands

Some actions work only ashore: the bank, boat upgrades, the shop, launching an
expedition. A background drill that needs one passes its next step through
`shoreErrand` (`drills/shore-errand.ts`), in both its `loop` and its `claimsAvatar`:

| The drill's step | Where the player is | What happens | Claims the player |
| --- | --- | --- | --- |
| not a command | anywhere | the step as it is | no |
| a command | ashore, not on a trip | the command goes out | yes |
| a command | at sea, and the drill calls it urgent | `повернутись` | yes |
| a command | anywhere else | waits for the shore | no |

While a drill claims the player, the dispatcher asks it first, does not ask the
blocking run, and lets it move the player. The claim is checked on every step, so
any landing counts: a full boat, a wave, falling asleep on the water, a stop, a
move typed by hand. The blocking run carries on afterwards from what the world
shows, so aggressive fishing sails out again by itself.

- **Urgency** is a function the drill supplies (`(world, now) => boolean`), asked
  only at sea. Without one the work waits for the next landing.
- **Per step.** A step the drill does not pass through `shoreErrand` goes out
  wherever the player is.
- **Hold.** A claim ashore lasts at most three minutes after the landing. Past that
  the command still goes out before the blocking run's, but nothing keeps the
  player ashore.
- **Fights and trips.** Nothing brings the player back during a guild raid or a sea
  boss, and a trip to the mine or the meadow is never cut short.
- **Misses.** A drill that got no usable answer returns a wait, not the command
  again. A wait claims nothing, so the player is let go and the work is tried at
  the next landing.
- **Several at once.** The claim order is in `arbitration.ts`: sea boss, boat bump,
  expeditioning, equipment bump, banking. Spending comes before the bank, so the
  bank deposits what is left.

The game's own rule for each command is in `preconditions.ts`: the bank commands
and `човен покращити` go out only ashore.

Banking uses it and is never urgent. [Expeditioning](#expeditioning) passes only
its launch through it, always urgent; collecting works at sea too. Boat bump
(urgent) and equipment bump (not urgent) are placeholders that will use it; see the
[plan](shore-errands.plan.md).

## Sea boss (temporary)

A quick way to join sea boss fights on every player, until drills can ask a team
layer to interrupt and resume each other. The drill itself is marked
`HACK(sea-boss)`; the claim it uses is now shared with [shore errands](#shore-errands).

**What happens.** A boss announcement (`🐙 … АТАКУЄ! HP: 3000 | У вас 15 хвилин! …`)
puts a boss in the shared world. It stays up until a `ПЕРЕМОЖЕНИЙ` or `ВТІК`
broadcast, until the game answers any player's attack with "зараз немає боса!", or
until the time the announcement states runs out. The `sea-boss` background drill on
each player then takes over:

1. In the mine or meadow it sends `стоп`, which ends the trip early for half the
   haul. Ashore it sends `виплисти`.
2. At sea it attacks every 20 s, alternating `атака` and `!атака`. Twitch drops a
   message identical to the account's previous one within 30 s, and the two texts
   differ, so no filler line is needed. If the game ever refuses `!атака`, set
   `ATTACK_TEXTS` in `sea-boss.drill.ts` to one text: the scheduler then puts a
   filler between two identical attacks by itself.
3. Once the boss it fought is beaten or gone, it sends `повернутись` and lets go.
   Only players it took out for that boss are brought back.

**How the blocking drill is kept quiet.** The drill declares `claimsAvatar`. While
that returns true, the dispatcher does not ask the player's blocking run at all,
asks the sea-boss run before other background runs, and lets it send commands that
move the player, which background drills otherwise may not. The blocking run never
stops; the panel shows it waiting with "Paused while sea-boss runs", and afterwards
it carries on from whatever the world shows, ashore.

**No `повернутись` while a boss is up.** The game refuses it ("Не можна повернутись
поки бос активний!"), and a refusal is asked again at once. So `preconditions.ts`
holds every return until the boss is gone: blocking drills and Initial's probe
both wait. A restart during a fight therefore delays startup until the boss is
beaten or flees, instead of failing it.

**Assumptions.** Sea bosses and the guild raid on the sea golem are taken never to
overlap, and the announcement's time is taken as exact. "зараз немає боса!" is
taken at its word: it ends the fight for everyone, even if a "beaten" broadcast was
missed. In the middle of a fight it is a game bug, which has been reported.

**Known gaps.** Nobody has seen the reply to `атака` from ashore or to `стоп` away from
the mine and meadow, so the drill never sends them there. After a restart during a
fight, no one fights until startup is done.

**Removing it.** Delete `sea-boss.drill.ts` and its place in the claim order
(`arbitration.ts`). `Drill.claimsAvatar` stays: shore errands use it. Keep the
return precondition.

## Playing by hand on a bot account

Messages typed on the bot's own account are recorded. If one looks like a game
command and lands between a dispatcher command and its reply, that command's result
is `ambiguous`. Initial then fails; other drills look at the world again and carry on.

## Not done yet

- One-time schedules and stop targets (M4).
- Per-account Twitch connections for team players (M5); see the
  [multi-player plan](multi-player.plan.md).
