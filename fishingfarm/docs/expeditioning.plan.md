# Expeditioning Plan

Status: both steps are built on `feat/expeditioning`. Step 1 (seeing expeditions) is
committed; step 2 (the drill, start options, overlay) is not, and has not run live.
An independent review of this plan against the code (2026-11-18) is folded in
below; where step 2 departs from the plan, "Built differently" says so.

## Task

From level 10 the game sends an invisible teammate on expeditions: launch one ashore,
it is away for 2 to 4 hours while the player does anything else, then its loot is
collected, ashore or at sea. Levels 11 to 15 and the extended prestige need that loot.

The Expeditioning drill (`expeditioning`, background) must:

- launch the next expedition as soon as the 30-minute cooldown allows;
- collect the loot when the expedition is back, and never lose it to a full
  inventory: keep at least **10** items of space free, selling first if needed;
- take two inputs when started by hand:
  - **which expedition**: chosen by the drill, or one the user names;
  - **how long**: until the next level's goods are in the inventory, a given number
    of expeditions, or until stopped.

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
minutes, loot ids), `LEVEL_GOODS` for levels 11 to 15, `EXPEDITION_LEVEL`,
`EXPEDITION_COOLDOWN_MINUTES`, `expeditionById`, `expeditionByTitle`. Step 2 puts
`ExpeditioningOptions` here too, so the drill and the control protocol can both see it.

### 2. The Artifact category (built)

- `GoodsCategory.Artifact`, and the twenty finds in `CATALOG_GOODS` (`jungle_crystal`,
  `cave_diamond`, `stalactite`, `ruins_artifact`, `ancient_coin`, `volcanic_core`,
  `obsidian_shard`, …). `syncCatalogGoods` writes them on `db:migrate`; the category
  column has no CHECK constraint, so no schema migration. The abyss goods come in as
  candidates once seen.
- Names win over icons, so `🍄Світний гриб` is the glowing mushroom, not Гриб.
- Active trips sell by category, so they never sell artifacts.
- **Step 2 (built):** icon-only inventory replies (`(216/216): 🧅8 🥕8`, sent once
  the list is long) resolved a shared icon to the first catalog entry, so a 💎
  jungle crystal read as the titan shard. A shared icon with no name now stays
  unknown. The cost: such an inventory does not count a 💎 or 🪨 find at all.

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
- `levelGoods: Fact<{ level; need }> | null` from a `!рівень` typed by hand. When it is
  about the next level it wins over `LEVEL_GOODS`; this is how levels after an extended
  prestige get their real needs.

### 5. Start options (step 2)

- `drills.start` gains `options?: unknown`, on both sides:
  - `fishingfarm`: `shared/protocol/control.ts`; the websocket body schema in
    `control-service.ts` (Elysia `t.Object` drops unknown fields); `drills-control.ts`;
    `PlayerControl.start`, which puts the options in the `runOnce` payload, so a retry
    with other options is refused;
  - `fisherman`: `shared/protocol/control.ts` and `drills.ts`, `overlay-actions.ts`,
    `start-addon.ts`.
- `Drill.configure?: (options: unknown) => Memory | Failure` checks the options and gives
  the run its first memory. `Lifecycle.start` and `createRun` take that memory; bad
  options reject the start with the reason.
- A drill with `configure` is started by hand only: the filter in `registry.ts` skips it.
  `DrillDefinitionView` gains `startedByHand`, set in `drills-snapshot.ts`.
- `ExpeditioningOptions` in `shared/protocol/expeditions.ts`:

  ```ts
  type ExpeditioningOptions = {
    // Null: the drill picks.
    expedition: ExpeditionId | null;
    until:
      | { kind: 'next-level' }
      | { kind: 'count'; count: number }
      | { kind: 'stopped' };
  };
  ```

Active runs and their memory survive a restart (`run-store.ts`), so the options and the
counts do too. Dates in memory are ISO strings, as banking keeps `retryAt`.

### 6. The drill (step 2)

New `drills/expeditioning/expeditioning.drill.ts`; the stub goes. Memory: the options,
expeditions launched and collected, voided harvests, the last sale time, the sales the
market refused, misses, the retry time, and the time of the last launch miss.

The loop, level-triggered, first match wins:

1. **Unknown profile**, or a level-up (`PLAYER_LEVELED_UP`) newer than it: `профіль`.
   Below level 10, or a named expedition not open yet: fail with the reason
   ("Руїни open at level 12"). The level-up reply seen in July (`🎉 @p підвищив рівень
   до 15! «Левіафан» | Витрачено: …`) is not detected today; its detector comes first.
2. **After a miss**: wait for the retry time.
3. **Unknown expedition state**, or a launch miss newer than the latest status reply:
   `експедиція статус`. Status works anywhere, so a miss never brings the player
   ashore again on its own.
4. **Out, before `endsAt`**: wait until then.
5. **Ready, or out past `endsAt`**: collect, wherever the player is:
   - space unknown, older than 2 minutes, or older than the last sale: `інв`;
   - fewer than 10 free: sell (below);
   - otherwise `експедиція забрати`.
6. **Inventory older than the latest harvest** (`collectedAt`): `інв`, so the goal and
   the choice see the loot.
7. **Goal reached**: done.
   - Next level: the inventory holds the next level's goods. With nothing to compare
     against (level 15, or unknown needs after an extended prestige) the run fails at
     once instead.
   - Count: that many expeditions launched by this run are collected. One already out
     when the run starts is collected first and does not count.
   - Until stopped: never.
8. **Cooldown ahead**: wait until `cooldownUntil`.
9. **Launch** `експедиція <аргумент>` through `shoreErrand`, urgent: at sea the player
   is brought back once the cooldown is over. All the helper's limits apply (no pull
   during a fight, trips not cut short, 3-minute hold ashore).

**Which expedition**, when none is named: the first open one, in table order, whose
loot holds a good the next level still lacks. With nothing lacking, or no needs known,
the highest open expedition. A named expedition always runs, even when it finds none of
the goods this player lacks: one player may collect artifacts for another. Next-level
mode then ends only when the goods turn up in the inventory from elsewhere (another
player, the market), and the wait reason says so.

**Making room**: sell the biggest stack among mine, meadow, seed and own-level extended
prestige goods, as many as it takes to reach 10 free (`продати <назва> <кількість>`).
Never artifacts, vegetables, rare finds, manor goods, goods the market refused before
(as active trips keep `unsellable`), or anything the next level needs. With nothing to
sell, wait 30 minutes and say so ("Inventory 265/270, nothing to sell"). The loot waits
in the game, so nothing is lost by waiting.

**Results** (`onResult`), modelled on banking:

- an answer only counts when the world read it (banking's `progressed`): a reply the
  world cannot read, or one that changes nothing, is a miss, so nothing repeats at once;
- a launch or a harvest moves the counts on;
- a void harvest adds to a count shown in every wait reason ("1 haul lost to a full
  inventory"); `onResult` has no other way to raise an alarm and keep the run;
- a refused sale adds the good to the refused list;
- `невідома локація` and `потрібен N рівень` fail the run;
- `спочатку повернись на берег!` is a miss, not a failure, as for banking;
- results of `повернутись` are ignored, as banking does;
- no answer is a miss with back-off: 1, 2, 4… minutes, at most 30.

### 7. Overlay (step 2)

The panel is one drill `<select>` and one Start/Stop button (`PlayerControls.tsx`), and
`getActiveDrillId` assumes one blocking drill. Expeditioning gets a block of its own
under it, not a row in that select: an Expedition picker (Auto, Джунглі … Безодня), an
Until picker (Next level, N expeditions with a number, Until stopped), Start/Stop, and
the run's status and reason. Defaults: Auto, Next level. The wait reasons carry the
progress ("Руїни back at 14:32", "Cooldown until 15:02", "2 of 5 collected").

### 8. Docs

- `docs/dispatcher-mode.md`: an Expeditioning section; it leaves the placeholder lists.
- `docs/shore-errands.plan.md`: status line.
- AGENTS.md: the detector path.

## Built differently (step 2)

- **No `startedByHand`** in `DrillDefinitionView`: the overlay block is made for
  Expeditioning and nothing else would read the flag.
- **Flags, not times**, for "read the inventory again after a sale" (`recount`) and
  "ask the status after an unclear launch" (`launchUnsure`). Comparing a reply's
  game time with the bot's clock could loop on clock skew; a flag is cleared by the
  reply itself.
- **The level comes before the status**, so a player below level 10 fails with the
  drill's reason instead of the game's refusal.
- **Auto never picks the abyss**: its argument is a guess. Named, it runs.
- **A prestige bump also makes the profile stale** (`world.stale.profile`), as a
  level-up does. The new `🎉 @p підвищив рівень до 15!` detector is in.
- **Refused sales are kept by the name sent**, and every refusal counts, not only
  "unknown goods": "not owned" and "not enough" mean the inventory misread it.
- **Logging**: drills cannot log, so the dispatcher logs every new decision of a run
  and every result it is handed (`dispatcher/run-log.ts`), for all drills.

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

- `drills/__tests__/expeditioning.drill.test.ts`: options; profile, status and miss
  questions; the failures; the choice (by the guide, by `!рівень`, named, never the
  abyss); launching ashore, at sea, from the mine, after the cooldown; the collect
  path (old room, recount, selling the biggest allowed stack, own extended prestige
  goods only, nothing to sell); each goal; every kind of result.
- `dispatcher/__tests__/expeditioning.simulation.test.ts` against the fake game:
  launch, wait, collect, cooldown, launch again until the count; selling before a
  harvest; letting the loot wait; collecting at sea without a return, then
  returning to launch; level 9 fails and nothing auto-starts.
- `lifecycle.simulation.test.ts`: started by hand only, bad options refused, options
  refused by a drill without them, options in the request hash.
- Fake game: expeditions in `support/fake-expeditions.ts`; a settable level and
  inventory size; artifact icons.
- Detectors: both level-up shapes. Resolver: a shared icon stays unknown.
- Overlay (`fisherman`): `__tests__/expeditioning.test.ts` for the block's view and
  the options it sends. The block itself has not been looked at in a browser.

## Rollout

1. **Seeing expeditions** (built): sections 1 to 4. Expeditions run by hand show up in
   the world, and expedition replies stop disturbing Scouting. No drill change.
2. **Running expeditions** (built): sections 5 to 8. First live run on linenmornings
   (level 10, close to 11): Auto, Next level.

Each step: `cd fishingfarm && bun run check`, and `cd fisherman && bun run compile` for
step 2.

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
  and 💎 (jungle crystal, titan shard) and 🪨 (stalactite, stone) then stay unknown,
  so next-level mode cannot see them there.

## Not covered

- `!рівень` and the extended prestige: separate drills later.
- Buying the missing goods on the market.
- Several players sharing one expedition plan; each player runs its own.
