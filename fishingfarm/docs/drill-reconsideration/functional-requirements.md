# Drills: intended functionality

Status: requirements captured for reconsideration on 2026-10-04. This document
records the intended product behavior, independent of the archived implementation.
It does not claim that every requirement was implemented or adequately verified.
The companion [architecture retrospective](architecture-retrospective.md) records
what we tried and why we are taking a fresh look. The
[architecture drivers](architecture-drivers.md) record the owner's direction for
the next attempt.

## Purpose

A drill is a named sequence of game actions. It may run once, repeat its sequence,
or perform work periodically. The user selects drills through the browser addon
instead of changing application code to choose an automation strategy.

The motivating examples were a temporary gather/fish/mine cycle, the earlier
continuous fishing behavior, periodic scouting, and the startup information
requests. Both fishing strategies should remain available as separate drills.
The temporary cycle code was source material to reuse, not code that needed to
survive separately from the new implementation.

## Initial catalog

| Drill | Kind | Intended behavior |
| --- | --- | --- |
| Initial | Startup | Discover current state, reconcile previous work, finish once per bot startup. Cannot be stopped. |
| Aggressive fishing | Blocking | Sail, fish using existing cooldown behavior, return when the boat is full, empty it, sail again. |
| Guild XP mining | Blocking | Return ashore if at sea. Then each round: fish once, dig or gather for five minutes (alternating, dig first), and while away sell exactly what the previous trip brought back, never more than the inventory holds; a sale whose message never reached the game is sold in the next round. The inventory keeps up to three worms as bait and one flint. Finding the player at sea mid-loop stops the drill. |
| Scouting | Nonblocking | Scout about every five minutes, respecting responses, retry/cooldown behavior, and optional relocation. |
| Intelligence | Nonblocking | Periodically refresh information, including existing hourly weather; eventually include event information. |
| Gardening | Nonblocking | Selectable empty drill; starting it immediately completes it. |
| Banking | Nonblocking | Selectable empty drill; starting it immediately completes it. |
| Expeditioning | Nonblocking | Unimplemented definition only. Visible, but starting and scheduling are disabled and rejected. Its complex behavior is deferred. |

The final name is **Guild XP mining**, with ID `guild-xp-mining`; earlier discussion
used “Guild points mining.” “Initial” is a working name, not a settled product name.
The gather/mine cycle was accepted as an incomplete initial strategy and can grow.

## Running, stopping, and switching

- There is one startup drill. It runs automatically and does not repeat.
- One blocking drill can be active at a time. Distinct nonblocking drills can run
  alongside it and each other. A drill cannot have duplicate active runs.
- Every blocking drill supports pre-loop, loop, and stop action sequences.
  Pre-loop and stop are empty by default, including both initial blocking drills.
- Pre-loop executes in order once per new run. Loop repetitions do not repeat it.
  Restart continues unfinished pre-loop work without replaying completed actions.
- Stopping a blocking drill cancels its pending pre-loop/loop work, disables normal
  transitions, enters stopping, executes stop actions in order, then becomes stopped.
  An empty stop sequence finishes immediately, including when stopped during pre-loop.
- Nonblocking drills have neither pre-loop nor stop-action sequences. Stopping
  cancels pending work and immediately marks them stopped.
- Commands already sent cannot be recalled. Their replies still update observed
  state, but cannot restart a stopped drill.
- Starting another blocking drill, manually or through a schedule, stops the current
  one first. The replacement starts its pre-loop only after the stop sequence ends.
  Replaced drills do not resume automatically.
- Switching drills does not end an activity already happening in the game. The
  replacement must reconcile location and occupation and may wait for completion.
- Progress must be visible: starting/running/stopping/stopped/completed/failed,
  current phase and step, waiting reason, timestamps, and termination/failure reason.

These rules apply to the configured player. Future support for multiple players
must scope ownership, startup readiness, and blocking exclusivity to each player.
Those players are expected to play as a team; see
[architecture drivers](architecture-drivers.md#driver-3-from-one-player-to-a-team).

## Location and scouting

Recognized locations are **sea, shore, mine, and meadow**. A missing observation
is absence of evidence, not an “unknown” location enum member. An unsupported
location value is an error. Keep location, observation timestamp, and source
message identity together. Older or replayed evidence must not overwrite newer
state.

Location comes from observed game outcomes. Queueing a command, delivering it,
or reaching an estimated activity end time does not prove a location change or
activity completion. Existing water-position and occupation behavior must remain
consistent with this state.

Scouting owns both the policy for choosing a discovered location and optional
relocation. Relocation is eligible at sea; shore, mine, meadow, or absent location
evidence prevent it. Eligibility must be the same for the same location regardless
of which blocking drill is active.

Recheck eligibility immediately before delivery. Reconsider deferred candidates
when location changes, discard expired ones, and cancel queued relocation when
scouting stops. Blocking drills react to observed relocation through their normal
reconciliation rather than controlling scouting's decision.

## Initial drill

### Information to establish

The important startup information is current location, weather, current two-day
event perks, boat buffs/details, all buffs, and profile. This list is not final.
The accepted first implementation retained the registered weather, buffs, boat,
profile, and inventory queries after location discovery. The mapping from every
requested information item to a supported command still needs further review;
unsupported event queries must not be invented.

### Fresh location discovery comes first

Always issue the registered sail command (`виплисти`) on startup, even if stored
location appears fresh. Match its reply to this player's startup probe.

| Observed sail outcome | Save | Next action |
| --- | --- | --- |
| Currently in the mine | Mine | Complete location discovery. |
| Currently in the meadow | Meadow | Complete location discovery. |
| Already on the water | Sea | Complete location discovery. |
| Successfully sailed from shore | Sea | Issue return and await confirmed arrival at shore. |

Recognize both the supplied meadow wording (“ти зараз в галявині! Зачекай поки
повернешся”) and the older gathering wording. Successful sailing detection must
not depend on boat tier or its particular icon/description.

Only a confirmed successful departure caused by the probe creates the obligation
to return. Cached shore state and delivery alone do not. The return belongs to
this startup probe; ordinary sailing must not acquire this behavior. Confirmed
return saves Shore and completes location discovery. Then information queries begin.

Use the incoming response's timestamp and message ID when saving evidence.
Replies for another player, wrong sources, pre-delivery messages, stale evidence,
and duplicates must not advance the probe. Known ambiguous responses must not be
guessed into a successful result.

### Failures and restart

Any required Initial command that fails terminally, is skipped/rejected, has a
recognized unsuccessful outcome, or remains unanswered fails Initial. Mine/meadow
and already-at-sea replies are successful sail-probe outcomes.

The response timeout is three minutes of unpaused time after delivery begins.
Do not automatically resend an unconfirmed probe sail or return. Preserve elapsed
response time across restart. Unsupported information with no query remains a
reported gap; an unanswered query is a failure, not successful completion with a gap.

This supersedes the earlier idea of ending startup successfully after a bounded
wait with unanswered-command gaps. Failed startup keeps regular manual starts,
recovered runs, scheduled starts, backgrounds, and fallback blocked. Schedule
management remains usable. Display the failed step and reason. No retry button was
requested; recovery requires restarting the bot.

Late replies still update observed state, but never revive failed Initial or
release startup gating. After restart, reconcile unfinished movement and preserve
any confirmed return obligation before performing this startup's fresh probe.
Do not duplicate queued or in-flight movement. Missing evidence leaves dependent
work visibly waiting; elapsed occupation time alone is insufficient.

## Recovery and default behavior

After successful Initial completion, resume saved active regular runs at their
saved phase/progress. Do not create duplicates or resume stopped/completed/failed
runs. Reevaluate stop times and conditions before allowing any new normal action.
A satisfied stop rule uses the drill's normal kind-specific stopping behavior.
Interrupted stop/switch operations must also finish in the correct order.

On first adoption, import the existing temporary resource cycle when enabled;
otherwise adopt the legacy aggressive fishing behavior. Retire legacy automatic
schedules and pending automation commands so two automation systems cannot run
at once. Preserve unrelated manual/emergency work and history.

Start scouting and intelligence after Initial on a fresh framework setup.
Afterwards, preserve explicit stopped state across restarts.

Guild XP mining is the **temporary configurable default**. If two minutes pass
after Initial succeeds without a blocking start or successful resume, start the
chosen fallback (shortened from ten minutes from bot startup on 2026-10-21).
First-startup adoption takes only the background drills, so the fallback is
what starts guild XP mining. Background activity does not suppress
fallback. Entering pre-loop counts as starting. Any blocking start/resume disables
fallback for that startup, even if the drill is later stopped. A recovered/imported
blocking drill takes precedence over fallback. Preserve the user's later choice
across restarts and upgrades; the eventual true default remains undecided.

## Schedules and conditions

- Support one-time schedules independently of whether a drill loops internally.
  Daily/weekly recurrence and arbitrary condition expressions were excluded.
- A schedule can specify a start time and resource/level requirements. Start when
  the time has arrived and **all** requirements hold.
- A run can specify a stop deadline and resource/level targets. Stop when **any**
  deadline or target is met, including during pre-loop execution.
- A blocking deadline begins its stop sequence; cleanup may finish later.
- Resource thresholds mean current inventory holdings, not lifetime gains. Level
  thresholds mean current player level. Thresholds are positive integers and
  resources use stable catalog identities.
- Use valid observations for the appropriate player. Unknown, malformed, or stale
  evidence cannot satisfy a threshold. Refresh required inventory/profile evidence
  at activation and at most once per minute while conditions remain pending.
- Eligible blocking schedules request a switch. Order simultaneous requests by
  eligibility time, then creation order; hold later requests while switching.
- After downtime, reconsider unconsumed schedules after Initial. Expire a schedule
  without starting it if its stop deadline has already passed.
- Canceling a schedule prevents its future start; stopping an already-started run
  is a separate operation.
- Gardening and banking can be scheduled and complete immediately. Future stop
  targets do not keep these empty drills alive. Expeditioning cannot be scheduled.

## Addon experience

Replace demo controls with authoritative backend controls to list definitions,
availability, runs, schedules, and fallback settings; start/stop drills; create and
cancel one-time schedules; and update fallback. Include request results and snapshots.

The overlay should show drill selection, blocking/background status, current
location, progress and waiting/failure details, startup gaps, and schedule/target
inputs. Show pre-loop as starting and stop actions as stopping. Describe gardening
and banking as having no actions yet. Show expeditioning as nonblocking and not
implemented, with start/schedule controls disabled.

Reconnect by loading authoritative backend state. Retried mutations carry request
IDs and must not run twice. The initial fallback selection is Guild XP mining.
An addon action editor and multiple-player selector were outside the first release.

## Reliability and acceptance

Shared maintenance pauses, fishing-police handling, transport throttling, and
observed state updates remain independent of selected drills. Separate sender and
bot processes must not permit drill commands while startup is reconciling or the
coordinator is unavailable. The accepted operational target was a readiness lease
renewed every five seconds and expiring after fifteen; emergency handling remains
independent.

Verify behavior with in-memory databases and fake delivery, including both loops,
concurrent backgrounds, blocking replacement, pre-loop/stop recovery, location
changes, scouting relocation, duplicate and late responses, uncertain delivery,
schedules and thresholds, fallback, addon reconnects, and legacy adoption.
Player-isolation tests must interleave two players' replies. Never use live game
commands for acceptance tests.

The design should make a drill's ordinary steps understandable without studying
transport or persistence machinery. Passing tests is necessary, but readability
and ease of reasoning are separate acceptance criteria.
