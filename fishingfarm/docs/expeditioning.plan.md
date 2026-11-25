# Expeditioning Plan

Status: both steps are built on `feat/expeditioning` (PR #34) and have not run live.
An independent review of this plan against the code (2026-11-18) is folded in
below. On 2026-11-20 the drill was slimmed: no start options and no overlay block.
On 2026-11-22 it became a levelling drill: it asks `рівень` what each level needs,
gathers that once by expedition, and buys the level with `рівень`, from 10 to 15.
"Slimmed" says what went and why.

## Task

From level 10 the game sends an invisible teammate on expeditions: launch one ashore,
it is away for 2 to 4 hours while the player does anything else, then its loot is
collected, ashore or at sea. Levels 11 to 15 and the extended prestige need that loot.

The Expeditioning drill (`expeditioning`, background) must:

- start by itself, like the other background drills, and take no options;
- run only from level 10, and level the player up to 15: ask `рівень` what the next
  level needs, gather the goods it lacks by expedition, and send `рівень` again
  once they are in, which buys the level when the XP is there too;
- not care about the XP: short of it, wait and ask `рівень` again (as soon as the
  world sees the XP, at the latest an hour on);
- stop at level 15: 128,000 XP then opens the extended prestige, left to the
  player;
- launch only ashore with no trip under way, as soon as the 30-minute cooldown
  allows, bringing the player back from sea for it (2026-11-22);
- collect the loot when the expedition is back, and never lose it to a full
  inventory: keep at least **10** items of space free, selling first if needed.

## Game facts

Sources: the game's guide (screenshot, 2026-11-18) and the chat logs of June and July
2026 (`app-state/local/logs/prev/chat-audit-2026-W29.jsonl`, `…-W30.jsonl`,
`chat-messages-export-JUL18T13-56-25.950.jsonl`).

### Expeditions

| Expedition | Argument | Opens at | Takes | Loot seen in the logs |
| --- | --- | --- | --- | --- |
| 🌴 Джунглі | `Джунглі` | level 10 | 2 h | 💎 Кристал Джунглів, 🌺 Екзотична квітка, 🪢 Ліанова мотузка, 🪶 Перо папуги, 🌰 Стародавнє насіння |
| 🦇 Печери | `Печери` | level 11 | 2 h 30 min | 💠 Печерний діамант, 🪨 Сталактит, 💫 Світний гриб, 🦇 Крило кажана, 💧 Підземна вода |
| 🏛️ Руїни | `Руїни` | level 12 | 3 h | 🏺 Артефакт руїн, 🪙 Стародавня монета, 📜 Містичний сувій, 🗿 Кам'яна табличка, ✨ Зачарований пил |
| 🌋 Вулкан | `Вулкан` | level 13 | 3 h 30 min | 💥 Вулканічне ядро, 🖤 Осколок обсидіану, 🔶 Есенція вогню, 🧱 Лавовий камінь, 🥀 Попіл фенікса |
| 🕳️ Безодня | `Безодня` (unverified) | level 14, extended prestige only | 4 h | guide: Кристали Безодні, Луска Левіафана; never seen |

### What each level needs

From the guide; levels 12 to 15 also appear in the logs as
`📊 @p, рівень 13 потребує: 🏺Артефакт руїн: 2/2✅ | 🪙Стародавня монета: 6/8❌`.

| Level | XP | Goods |
| --- | --- | --- |
| 11 | 58,000 | 3 💎 Кристал Джунглів |
| 12 | 68,000 | 2 💠 Печерний діамант, 5 🪨 Сталактит |
| 13 | 80,000 | 2 🏺 Артефакт руїн, 8 🪙 Стародавня монета |
| 14 | 95,000 | 2 💥 Вулканічне ядро, 4 🖤 Осколок обсидіану |
| 15 | 112,500 | 1 each: 💥 Вулканічне ядро, 🏺 Артефакт руїн, 💠 Печерний діамант, 💎 Кристал Джунглів |

`!рівень` spends the goods and raises the level. The extended prestige needs
"ресурси з кожної експедиції"; the amounts are unknown.

### Commands and replies

| We send | The game answers |
| --- | --- |
| `!експедиція` | `🗺️ @p, доступні експедиції: 🌴Джунглі (рів.10, 2г) \| 🦇Печери (рів.11, 2г30хв) — !експедиція <назва>`; below level 10 `@p, потрібен 10 рівень для експедицій! 🗺️`; while one is out, its status |
| `!експедиція Руїни` | `🗺️ @p вирушив в експедицію: 🏛️Руїни! Тривалість: 3г \| !експедиція статус`; `@p, кулдаун на експедицію: 29хв 🗺️`; `@p, невідома локація! !експедиція щоб побачити список 🗺️`; on a mine or meadow trip `@p, ти зараз зайнятий! 🗺️` |
| `!експедиція статус` | `🗺️ @p, експедиція до Руїни... Залишилось: 0г 8хв`; `🗺️ @p, експедиція до Руїни завершена! Напиши !експедиція забрати щоб отримати лут 🎒`; `@p, ти не на експедиції 🗺️` |
| `!експедиція забрати` | `🗺️ @p, експедиція до Печери завершена! Здобич: 💠Печерний діамантx1 🪨Сталактитx1`; `…Здобич: нічого 😔`; `…Здобич: нічого 😔 \| 🎒 Інвентар повний!` |

Every command goes out with `!`, and the argument in the letter case of the game's
list (`Руїни`, not `руїни`): the game recognises nothing else (user, 2026-11-20).
In July lowercase launches without `!` still worked, so this is newer.

What the logs show:

- **No end notice.** The game says nothing when an expedition comes back. The end is
  the launch time plus the duration, or what `експедиція статус` reports.
- **Loot waits.** A finished expedition keeps its loot until `забрати`; one was
  collected more than four hours late.
- **Cooldown from the harvest.** 30 minutes from `забрати`, shown in whole minutes
  rounded down (harvest at 11:13:55, `21хв` at 11:22:36). A void harvest starts it too.
- **Loot is random**: 0 to 6 items per expedition, and "нічого 😔" happens with room
  to spare.
- **A full inventory voids the loot**: 2026-07-20 15:52:44, inventory at 270/270.
- **Space counts items, not kinds**: `🎒 @p (105/270): …`.
- **Durations are fixed.** Status replies line up with the listed time; cooldown buffs
  do not shorten it.
- **Launching works only ashore** (user's account). Every launch in July came right
  after a landing; the refusal at sea has not been logged.
- **Collecting works anywhere**: at sea, ashore, and during mine and meadow trips
  (2026-07-25 12:28 and 07-26 13:42 in the mine, 07-19 11:13 in the meadow).
- `експедиція завершити` is not a command.
- **Icons drift**, names do not: 💫 and 🍄 Світний гриб, 💥 and 🔥 Вулканічне ядро.
  🍄 is also Гриб, 🔥 Кремінь, 💎 the titan shard and amber, 🪨 камінь.

Players on 2026-11-18: linenmornings level 10 (56,483 XP), gazdazubb level 10 after
extended prestige 1, plainvale, thirdfile and dusk_rue level 9.

## What is already there

- `expeditioningDrill` stub in `drills/empty.drills.ts`, `implemented: false`; its
  place in `CLAIM_PRIORITY` is set (after boat bump, before equipment bump).
- `shoreErrand` (`drills/shore-errand.ts`), with banking as the model user.
- `ResourcesCommands.Sell` (`продати <назва> <кількість|все>`) works away from the
  shore; `ResourcesCommands.Inventory` (`інв`) works anywhere.
- `world.profile` gives the level and the extended prestige level.
- The `інв` extractor reads the space (`capacity.used`, `capacity.total`), but the
  world keeps only the items, and only goods the catalog knows. The twenty expedition
  finds sit in `goods_catalog_candidates`, so the world cannot see them yet.
- Before step 1, every reply that starts with 🗺️ was typed `INTELLIGENCE_RESULT` by
  the very first detector (`detectByOriginalTypeDetector` and the 🗺️ marker). Each
  expedition reply then reset the scout cooldown and replaced the scout candidate,
  which would have broken Scouting once a drill asked for status. Detectors live in
  `processor/handlers/02-message-type-detectors/` (AGENTS.md still says `workers/`).
- `00-filter-out-message.handler.ts` drops any message containing `інвентар повний`.
  The match is case-sensitive and the loot message says `Інвентар повний`, so it gets
  through.
- Drills take no start options: `drills.start` carries only the drill and the player,
  and a run starts from `initialMemory`. Every implemented background drill starts
  by itself after Initial, and the overlay lists only blocking drills.

## Design

### 1. Game data (built)

`shared/protocol/expeditions.ts`, added to the allowed imports in
`scripts/check-drill-imports.ts` so drills, the world and the processor share it:
`ExpeditionId`, `EXPEDITIONS` (title, icon, argument, level, extended prestige,
minutes, loot ids), `EXPEDITION_LEVEL`, `EXPEDITION_COOLDOWN_MINUTES`,
`expeditionById`, `expeditionByTitle`. The guide's level table above is kept here
only: the drill takes each level's needs from `рівень`.

### 2. The Artifact category (built)

- `GoodsCategory.Artifact`, and the twenty finds in `CATALOG_GOODS` (`jungle_crystal`,
  `cave_diamond`, `stalactite`, `ruins_artifact`, `ancient_coin`, `volcanic_core`,
  `obsidian_shard`, …). `syncCatalogGoods` writes them on `db:migrate` and, since
  2026-11-22, on every bot start; the category column has no CHECK constraint, so
  no schema migration. The abyss goods come in as
  candidates once seen.
- Names win over icons, so `🍄Світний гриб` is the glowing mushroom, not Гриб.
- Active trips sell by category, so they never sell artifacts.
- **Worked around:** icon-only inventory replies (`(216/216): 🧅8 🥕8`, sent once
  the list is long) resolve a shared icon to the first catalog entry, so a 💎 jungle
  crystal reads as the titan shard. The drill counts by the higher of the inventory
  and the `рівень` reply, and asks `рівень` hourly, which corrects it.

### 3. Messages and commands (built)

New `BotsMessageType` values, detectors (`detect-expedition.detector.ts`) and
extractors (`expedition-meaning.extractor.ts`):

| Type | Recognised by | Meaning |
| --- | --- | --- |
| `EXPEDITION_LIST` | 🗺️ + `доступні експедиції:` | none out |
| `EXPEDITION_STARTED` | 🗺️ + `вирушив в експедицію:` | expedition, duration |
| `EXPEDITION_IN_PROGRESS` | 🗺️ + `експедиція до … Залишилось:` | expedition, time left |
| `EXPEDITION_READY` | 🗺️ + `… завершена! Напиши !експедиція забрати` | expedition |
| `EXPEDITION_LOOT` | 🗺️ + `… завершена! Здобич:` | expedition, items, `voided` |
| `EXPEDITION_COOLDOWN` | `кулдаун на експедицію:` | time left |
| `EXPEDITION_NONE` | `ти не на експедиції 🗺️` | none out |
| `EXPEDITION_UNKNOWN` | `невідома локація! …` | bad argument |
| `EXPEDITION_LEVEL_REQUIRED` | `потрібен N рівень для експедицій!` | the level |
| `LEVEL_GOODS` | 📊 + `рівень N потребує:` | level, goods have/need |

- The five 🗺️ detectors run before `detectByOriginalTypeDetector`, the one deliberate
  exception to the "nothing at the start" rule; sea finds stay `INTELLIGENCE_RESULT`.
- The loot line has its own parser: items follow each other with no space before the
  count (`💠Печерний діамантx1 🪨Сталактитx1`). Loot and `LEVEL_GOODS` are resolved
  against the catalog, so unknown goods (the abyss) land in the candidates.
- The `інв` extractor now stores a null capacity when the header does not say it,
  instead of 0 of 180.

`ExpeditionCommands` (`shared/protocol/commands/expedition.ts`):

- `LAUNCH` `!експедиція <Аргумент>`: started; list (no argument); cooldown, unknown
  location, level too low; assumed refusals ashore-only (`ACTION_REQUIRES_SHORE`) and
  one already out (in progress, ready). Ashore only in `preconditions.ts`; not `body`.
- `STATUS` `!експедиція статус`: in progress, ready, none; level too low.
- `COLLECT` `!експедиція забрати`: loot (also when voided); none; assumed "not back yet"
  (in progress). Goes out anywhere.

There is no list command. It would share its text with the launch, and
`resolveManualCommand` breaks ties by definition order, so a launch typed by hand could
be taken for it and hold the slot until the timeout.

### 4. World (built)

- `inventorySpace: Fact<{ used; total }> | null` from the latest `інв` reply
  (`inventory-space-reader.ts`).
- `expedition: Fact<ExpeditionState> | null` (`expedition-reader.ts`): `status`
  (idle, out, ready) and `expedition` from the newest list, launch, status, ready, loot
  or none reply; `endsAt` = launch + duration, or status time + time left, plus a
  minute; `cooldownUntil` = latest loot + 31 minutes, or a cooldown reply + its time +
  a minute; `collectedAt` and `voided` from the latest loot.
- `levelGoods: Fact<{ level; need; have; xp }> | null` from the latest `рівень`
  reply, whoever asked: what the level needs, what the player has, and the XP while
  it is short.

### 5. The drill (step 2, built)

`drills/expeditioning/`: `expeditioning.drill.ts` (the loop), `goods.ts` (counts,
choice, sale), `results.ts`, `memory.ts`. The stub is gone. It is an implemented
background drill, so it starts by itself after Initial. `ProfileCommands.LEVEL`
sends `рівень` (answered without `!`, 2026-11-19); its replies are `LEVEL_GOODS`
and the `🎉 … підвищив рівень до N!` level-up.

`рівень` facts from the logs: the reply lists the goods with `have/need✅❌`, and
the XP first only while it is short (`рівень 11 потребує: XP: 50,209/58,000 |
💎Кристал Джунглів: 0/3❌`). Levels 11 to 15 need 58,000, 68,000, 80,000, 95,000
and 112,500 XP. The world reads the XP part into `levelGoods.xp`, and main's
profile reader (#35) now also takes the bought level-up.

Memory: harvests voided, sales the market refused, a recount flag after a sale or a
level-up, misses with the retry time and the last missed command, and an "unsure
launch" flag. Flags, not times: comparing a reply's game time with the bot's clock
could loop on clock skew; a flag is cleared by the reply itself.

The loop, level-triggered, first match wins:

1. **After a miss**: wait for the retry time.
2. **Profile unknown**: `профіль`. The world carries the level forward through
   level-ups and prestiges, bought ones included; Intelligence asks a stale profile
   again. **Below level 10**: rest, without failing.
3. **Expedition state unknown**, or after an unclear launch: `!експедиція статус`.
4. **Out, before `endsAt`**: wait until then.
5. **Ready, or out past `endsAt`**: collect, wherever the player is:
   - space unknown, older than 2 minutes, or a sale since: `інв`;
   - fewer than 10 free: sell (below);
   - otherwise `!експедиція забрати`.
6. **Level 15**: rest, saying whether the 128,000 XP for the extended prestige is in.
7. **No fresh `рівень` reply** (none about a level ahead, or older than an hour):
   `рівень`. The reply is the only source of a level's needs, so the guide's table
   is gone from the code; the extended prestige case needs nothing special.
8. **Inventory older than the latest harvest**: `інв`.
9. **Goods lacking**: wait out the cooldown, then launch `!експедиція <Назва>`
   through `shoreErrand`, urgent: ashore with no trip under way it goes out and
   claims the player for at most 3 minutes after the landing; at sea it brings the
   player back first, unless a raid or a sea boss is on; on a trip it waits for
   the landing.
10. **Goods in**: `рівень` once the inventory shows them after the reply. A reply
    newer than that, with the goods ✅ and the XP short, waits for the world's XP
    to reach the need, or an hour, then asks again. After a level-up the reply is
    about a level passed, so step 7 asks about the next one; the scheduler puts a
    filler between the two identical commands.

**Counting**: by the `рівень` reply, or by the inventory once that is newer, taking
the higher count. Goods only leave by a level-up, which brings a new reply. A long
inventory lists only icons and can hide a 💎; the reply, asked hourly, corrects it.

**Which expedition**: the first open one, in table order, whose loot holds a good
the level still lacks. Never the abyss: nobody has seen its loot.

**Making room**: sell the biggest stack among mine, meadow, seed and own-level extended
prestige goods, as many as it takes to reach 10 free (`продати <назва> <кількість>`).
Never artifacts, vegetables, rare finds, manor goods, goods the market refused before,
or anything the level needs. With nothing to sell, wait 30 minutes and read the room
again. The loot waits in the game, so nothing is lost by waiting.

**Selling the spares** (2026-11-25): right after a harvest, once `рівень` and the
inventory have been read, each good it brought that the level ahead does not need is
sold, one good per command, exactly as many as the harvest brought, so what earlier
harvests left stays. Each good is offered once per harvest, whatever the market
answers. Goods the level needs are never sold, and neither are their leftovers after
the level-up: the world forgets a harvest's loot (`ExpeditionState.loot`) once a
level-up or a prestige follows it, so a restart cannot sell them either. They stay
for a later level or the extended prestige. Nothing is sold while `рівень` names
goods the catalog does not know. The market buys expedition goods (players sold
🦇, 💧, 🪢, 🪶 and 🌺 by hand on 2026-11-23 to 25).

**Results** (`onResult`), modelled on banking:

- an answer only counts when the world read it (banking's `progressed`): a reply the
  world cannot read, or one that changes nothing, is a miss, so nothing repeats at once;
- a `рівень` reply counts only about a level still ahead; a level-up always counts;
- a void harvest adds to a count shown in every wait reason ("1 haul lost to a full
  inventory");
- a refused sale adds the good to the refused list; any sale makes the inventory
  read again;
- `невідома локація` and `потрібен N рівень` fail the run;
- `спочатку повернись на берег!` and `ти зараз зайнятий! 🗺️` are misses;
- results of `повернутись` are ignored, as banking does;
- no answer is a miss with back-off: 1, 2, 4… minutes, at most 30.

### 6. Logging (step 2, built)

Drills cannot log, so the dispatcher logs every new decision of a run and every
result it is handed (`dispatcher/run-log.ts`), for all drills.

### 7. Slimmed (2026-11-20)

Cut from the first step 2, which the PR first carried:

- **Start options** (`drills.start` options, `Drill.configure`, a named expedition,
  "until next level / N expeditions / stopped") and the **overlay block** for them.
  The drill takes no options and starts by itself.
- **The urgent launch**: it brought the player back from sea. Launching waited
  for a landing until 2026-11-22, when it went back to urgent: a player who fishes
  for hours left the expedition idle the whole time.
- **The shared-icon change** in the goods resolver: with either rule a 💎 jungle
  crystal in an icon-only inventory goes uncounted, so it changed nothing here.
- The goal went from "next level's goods once" to "three times", and back to once
  when the drill took over levelling up (2026-11-22).

### 8. Docs

- `docs/dispatcher-mode.md`: an Expeditioning section; it leaves the placeholder lists.
- `docs/shore-errands.plan.md`: status line.
- AGENTS.md: the detector path.

## Tests

Step 1 (built, `bun run check` passes with 950 tests):

- `detect-command-replies.test.ts`: every reply shape, through filter, marker,
  addressee, normalisation and detection; a sea find stays `INTELLIGENCE_RESULT`.
- `expedition-meaning.extractor.test.ts`: loot with spaces in names, icon drift, empty,
  voided, unknown goods; level needs.
- `world/__tests__/expedition-reader.test.ts`: raw chat through the whole processor
  into the world: list, launch, hours and minutes, status, ready, loot, void, cooldown
  reply, none, sea finds, level needs, space, artifacts in the inventory.
- `shared/protocol/__tests__/expeditions.test.ts`: loot and level ids are catalog
  artifacts, one expedition per artifact, lookups.
- `preconditions.test.ts`: launch ashore only; status and collect anywhere.
- `migrate.test.ts`: 55 catalog rows; the "good outside the list" example changed.

Step 2 (built):

- `drills/__tests__/expeditioning.drill.test.ts`: profile, status and miss questions;
  rest below level 10 and at 15; asking `рівень` (none, an hour old, a level
  passed); the choice in table order; counting by the newer of the reply and the
  inventory; levelling up once the goods are in, waiting for short XP, asking as
  soon as the world sees it; launching ashore only, never from the sea or a trip,
  after the cooldown; the collect path; every kind of result.
- `dispatcher/__tests__/expeditioning.simulation.test.ts` against the fake game:
  started by itself, `рівень`, launch, collect, `рівень` buys level 11, `рівень`
  about 12, then Печери after the cooldown; short XP waits and the hourly ask buys
  the level; selling before a harvest; letting the loot wait; collecting at sea,
  then launching only after a landing; resting at level 9 and starting at the
  level-up.
- `active-trip.simulation.test.ts`: its player is level 9, so Expeditioning rests
  and only the trip's own `інв` are counted.
- Startup and players simulations: Expeditioning is among the auto-started drills.
- Fake game: expeditions and `рівень` in `support/fake-expeditions.ts`; a settable
  level, XP and inventory size; artifact icons.
- Detectors: both level-up shapes, and `ти зараз зайнятий! 🗺️`. Extractor and
  world: the XP part of a `рівень` reply; a bought level-up raises the profile.

## Rollout

1. **Seeing expeditions** (built): sections 1 to 4. Expeditions run by hand show up in
   the world, and expedition replies stop disturbing Scouting. No drill change.
2. **Running expeditions** (built): sections 5 to 8. It starts by itself on every
   player once merged; linenmornings (level 10) is the first to launch.

Each step: `cd fishingfarm && bun run check`.

## Open questions

To check live by hand:

- The reply to a launch at sea; assumed `спочатку повернись на берег!`. On a meadow
  trip it is `ти зараз зайнятий! 🗺️` (2026-11-19), now a refusal of the launch.
- The reply to a launch while one is out, and to `забрати` before the end.
- What level 11 needs after an extended prestige: `!рівень` on gazdazubb shows it.
  Check its inventory and XP first: the command spends nothing only while a good or
  the XP is missing.
- The abyss argument, loot names and icons.

Answered from the logs: collecting and status work in the mine and the meadow
(2026-07-26 13:16 status and 13:42 collect during a mine trip).

With the game developer:

- Does an inventory with some room keep part of the loot, or lose all of it? Assumed
  all-or-nothing; 10 free covers the 6 seen.
- The permanent model for expedition goods.
- Can expedition finds get icons of their own? A long inventory lists only icons,
  and 💎 (jungle crystal, titan shard) and 🪨 (stalactite, stone) then cannot be
  told apart, so the drill does not count them there.

## Not covered

- The extended prestige itself: the drill stops at level 15.
- What `рівень` answers at level 15; the drill never sends it there.
- Buying the missing goods on the market.
- Several players sharing one expedition plan; each player runs its own.
