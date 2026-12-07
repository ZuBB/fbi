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
rejected.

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

**Intelligence** keeps facts fresh. On every player it asks `бафивсе` when the buffs
changed, and `профіль` after anything that can change the XP or the prestige
without the chat naming the XP:

- a bottle quest or story, a `дейлі` quest, the player's share of the weekly quest
  or its reward;
- a new tier in any category of `досягнення` (🎣 💎 ⛵ ⛏️ 🌿 🧪 🦑 📜 ⭐ 💰, each on its
  own: `🏆 … отримав досягнення ⛏️Геолог!`, `… earned achievement ⛵Sailor!`), or a
  fish-count milestone (`🏆 … 1,000 риб! ТИСЯЧНИК! +10000💰 +2000xp`). A tier pays
  fur, some a rarity buff, and the top ones (`🌿Мудрець`, `⛏️Титан`) the 📖x2 XP
  buff for 24 hours. In the logs no tier paid XP of its own;
- the daily bonus (`🎁 … щоденний бонус`): every profile in the logs that spanned
  one had gained 25-55 XP more than the chat showed. The streak multiplier
  (`Серія: 🔥 N/30 (x1.9)`) did not change it: gazdazubb got 49-50 XP on days
  12-20 (x2.1-x2.9) and 54-55 on days 1-2 at a higher ★. No profile reply follows
  a claim on days 21-30, so the end of the streak is unmeasured;
- a missed police check (`🚨 … не пред'явив документи!`, `… не пройшов перевірку!`,
  `… проігнорував інспектора!`), since missing several is said to cost XP;
- a sea boss win the player hit the boss for (the win broadcast names only the top
  three, so a hit in the 15 minutes before it counts);
- a guild raid win the player hit the boss for (`🏆 ⚔️ … перемогли боса!`, which
  names nobody, so a hit in the 15 minutes before it counts). In the logs some
  wins came with 170-490 XP the chat never named, and others with none;
- a cup result that names the player: the day's (`🏆 🐟 Рибалка: 🥇 @… — 157
  (+50000💰) | …`, one per category, 22:00 UTC) or the week's (`🏆🏆 Кубок тижня 🐟
  Рибалка: 🥇 @… — 4383 (+100000💰) | …`, Monday 00:03 Kyiv time). The guide lists
  only fur as the prize; this checks that no XP comes with it;
- a moon wish (`🌙 … загадав бажання місяцю…`) or a new aquarium species
  (`🐠 … НОВИЙ ВИД для акваріуму: …`). Neither is known to pay XP, but several
  unexplained 100 XP gaps in the logs had new species in them;
- a prestige or an extended prestige.

On the main player it also asks for the hourly weather and the two-day event. A
`профіль` that gets no reply is asked again after 1, 2, 4… minutes, at most every
half hour.

Between `профіль` replies the world keeps the profile up to date itself: it adds
the XP each catch, junk catch, 🧓 stranger's hint, quest, story, milestone and
tutorial step names, and takes the level from `досяг рівня N`. Up to Lv.10 it also
works the level out from the XP, since a jump over several levels (a story's
`+7500XP` at Lv.1) names no level-up; levels start at 100, 300, 600, 1200, 2500,
5000, 10000, 20000 and 50000 XP. XP is a running total that a level-up does not
reset. Either prestige starts the player again from level 1 with no XP:
`ПРЕСТИЖ N!` sets ★N, and `ПОКРАЩЕНИЙ ПРЕСТИЖ N! ⭐ | -1★ звичайного престижу | …`
sets ✦N and takes one ★. The overlay can lag behind the game until the next
`профіль` reply. The rod's details (`Lv.9 … | Вудка Посейдона | +30% улов | …`)
carry no prestige marks and are not read as a profile.

The 📖x2 XP buff (shown by `бафивсе`), from a story or a top achievement tier,
doubles catch XP, and the catch line names the doubled amount: gazdazubb's Сом paid
`+24xp` before the 2026-11-18 story and `+50xp` a minute after it, and Налим paid
`+21xp` before `🌿Мудрець` and `+42xp` after. Quest XP is not doubled: completions
name the XP the bottle offered (all 334 in the logs), and the profile replies during
that buff grew by exactly the XP the chat named, two quests included. So the
estimate needs no rule for the buff.

A story (`історія`) runs 6-8 steps for as long as the player takes, and the next
one starts on the player's `історія` once 48 hours have passed since the last
ended. Its completion names the XP with the difficulty multiplier already applied,
and the profile replies matched it exactly (`32 + 7500 = 7532xp`):

| Difficulty      | Multiplier | XP, player with a ★ | XP, player without |
| --------------- | ---------- | ------------------- | ------------------ |
| ⭐Легка         | none       | 3000                | 2000               |
| ⭐⭐Середня     | x1.3       | 3900                | 2600               |
| ⭐⭐⭐Складна   | x1.7       | 5100                | not seen           |
| ⭐⭐⭐⭐Екстрім | x2.5       | 7500                | not seen           |

It also pays fur, five times the XP with a ★ and four times without
(`+19,500🪶 +3900XP`), which the balance's `зароблено` counted. A player with a ★
also gets the 📖x2 XP buff for 24 hours, so a story never ends under its own buff.
Once, gazdazubb got `+6500XP (x1.3)` and `Бонус престижу: +25,000 ліміт після
престижу` instead of the buff.

Every `профіль` reply of our players is also written to `profile_reconciliations`,
beside what the world estimated just before it: the levels and XP of both, the gap
(`xp_gap`, reply minus estimate), the XP the chat named since the previous reply,
whether the 📖x2 XP buff was on at some point in between (`xp_book_active`), how
many of each message type the player got in between (`events`, with channel-wide
news under `shared:`), and every message in between that asks `профіль` again,
plus the channel's boss wins and cup results (`suspects`: `[{ type, at, text }]`,
oldest first). The processor logs each one with its suspects, as a warning when a
level or prestige changed unseen.

Each of those messages asks `профіль` again, so a row with suspects usually holds
just one, and its gap is what that message paid. To see what pays unseen XP:

```sql
SELECT player_id, replied_at, xp_gap, shown_xp, xp_book_active, suspects
FROM profile_reconciliations
WHERE xp_gap <> 0 OR suspects <> '[]'
ORDER BY replied_at DESC;
```

And the gap after each kind of suspect, from rows that hold just one:

```sql
SELECT json_extract(suspects, '$[0].type') AS suspect,
  count(*) AS replies, min(xp_gap), max(xp_gap), avg(xp_gap)
FROM profile_reconciliations
WHERE json_array_length(suspects) = 1
GROUP BY suspect
ORDER BY suspect;
```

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

From level 10, levels are bought with XP and expedition goods: `рівень` lists what
the next level needs, and with all of it on hand it spends the goods and raises the
level. The `expeditioning` drill levels a player from 10 to 15 this way. It starts
by itself, like the other background drills, takes no options, and rests below
level 10.

The loop, first match wins:

1. After a command brought no usable answer: wait 1, 2, 4… minutes, at most 30.
2. Profile unknown: `профіль`. The world carries the level through level-ups,
   bought ones included, and Intelligence asks a stale profile again. Below level
   10: rest.
3. Nothing known about the expedition, or a launch that may have gone out:
   `!експедиція статус`.
4. Out: wait until it is back (launch plus duration, or the status's time left,
   plus a minute; the game sends no notice).
5. Back: collect it wherever the player is, at sea and on a trip too. First `інв`
   unless the room was read in the last 2 minutes and nothing was sold since. With
   fewer than 10 free, sell the biggest stack of mine, meadow or seed goods, or the
   player's own extended prestige goods (`продати <назва> <кількість>`), as many as
   it takes. Never artifacts, vegetables, rare finds, manor goods, anything the
   level needs, or anything the market refused before. With nothing to sell, wait
   half an hour and read the room again; the loot waits in the game.
6. Level 15: rest. 128,000 XP opens the extended prestige, which the drill leaves to
   the player.
7. No `рівень` reply about the next level, or one older than an hour: `рівень`.
   The reply is the only source of what a level needs, so the drill works after an
   extended prestige too. A reply naming a good the catalog does not know is
   asked again after 15 minutes, and the drill never takes that good for in: it
   still gathers the goods it knows, then waits.
8. `інв` after every harvest.
9. Goods still lacking: wait out the cooldown (30 minutes from the harvest, plus a
   minute), then launch the first open expedition, in the order they open, that
   brings one: `!експедиція <Назва>`. It is an urgent [shore errand](#shore-errands):
   the game refuses it at sea and on a trip (`ти зараз зайнятий! 🗺️`), so a player
   at sea is brought back ashore for it unless a raid or a sea boss is on. A trip to
   the mine or the meadow is never cut short: the launch waits for it to end.
10. Goods in: `рівень`, which buys the level. A reply that still names the level
    means the XP is short (`XP: 50,209/58,000 | …`): the drill waits until the
    world sees that XP, or an hour, and asks again. After a level-up it asks
    `рівень` about the next level; the scheduler puts a filler between the two.

The drill counts the goods by the newer of the `рівень` reply and the inventory,
taking the higher count. Inventories with many kinds come back as icons only
(`💎2`), which can hide the finds; the hourly `рівень` corrects the count then.

Every expedition command goes out with `!`, and a launch names the expedition in
the letter case the game lists it (`!експедиція Руїни`); the game does not
recognise it otherwise. A launch during a mine or meadow trip gets
`ти зараз зайнятий! 🗺️`, which counts as a miss. `рівень` goes out without `!`.

Every wait reason carries the level's goods ("level 11: 💎Кристал Джунглів 2/3")
and any harvest lost to a full inventory ("1 haul lost to a full inventory"),
which should never happen. `невідома локація` and `потрібен N рівень` fail the run.

Manual `chat.command` messages take the same command slot as drills, so they never
interleave with drill commands.

## Guild XP mining

A blocking drill that farms guild XP on five-minute trips. Mine and meadow trips
take turns, `копати` first. After each return it casts once with `р`, starts the
next trip, and sells while the player is away.

Every haul is noted as unsold goods. Each trip back is followed by one group's
turn:

1. After the 1st trip (mine): extended prestige goods, plus any good no other group
   takes.
2. After the 2nd (meadow): meadow goods.
3. After the 3rd (mine): mine goods.
4. After the 4th (meadow): seeds.

The 5th trip starts the cycle over.

- **Inventory check.** A turn sends `інв` only when its group has something unsold.
  It then sells each of the group's items once, never more than the inventory
  holds. The inventory keeps three worms as bait and one flint.
- **Pacing.** Sales go out one every 30 seconds after `інв`, so a round never
  bursts. Once the player is back, the rest go at once.
- **Lost and refused sales.** A sale the game never answers waits for its group's
  next turn. An item the market calls unknown is never sold again.
- **Stopping.** It cuts the trip short with `стоп`, and anything still unsold stays
  in the inventory.

Replayed on the real hauls of 2026-11-17 to 11-23, this sends 32–41% fewer
`продати` than selling everything after every trip. The most `продати` in one round
drop from 9 to 6.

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
  `db:migrate` and every bot start write their title, icon and category into the
  catalog, so a catalog change needs no migration.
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

Banking and [Expeditioning](#expeditioning) use it. Banking is not urgent;
Expeditioning's launch is, and it passes only its launch through it; collecting
works at sea too. Boat
bump (urgent) and equipment bump (not urgent) are placeholders that will use it;
see the [plan](shore-errands.plan.md).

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

## When the game does not answer

`modules/game-presence/` pauses every player (`game-offline`, all lanes) while the game bot
is silent, and lifts the pause on its next message to anyone.

| Helix says      | Pauses after                  |
| --------------- | ----------------------------- |
| live or unknown | 3 unanswered sends over 150 s |
| stream is off   | 2 unanswered sends over 90 s  |

- The stream status never pauses by itself: the game may answer in an offline channel.
  It is read once a minute with an app token from the stored `twitch:app` credentials.
- While paused, one player sends `!погода` every five minutes, and at once when the stream
  comes back.
- On recovery, a startup that had not completed runs again, so no restart is needed. With
  fewer than three enabled players, a boot into an outage is not detected before startup
  fails.
- `GAME_PRESENCE_ENABLED=false` turns it off.
