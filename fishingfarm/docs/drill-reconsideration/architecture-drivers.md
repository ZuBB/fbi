# Drills: architectural drivers for the next attempt

Status: owner input recorded on 2026-10-09, before the next architecture proposal.
It captures why the owner thinks earlier approaches struggled and what the next
architecture must accommodate. It sets direction, not a design. Statements the
owner made as hypotheses are marked as such. Companion documents:
[functional requirements](functional-requirements.md) (intended behavior) and
[architecture retrospective](architecture-retrospective.md) (what we tried).

## Summary

1. The project started event-driven. That carried simple reactions but reached its
   limits once flows grew more complex.
2. Drills remain the right idea. Their implementation became more complex than it
   should be, possibly because they were built on that event-driven foundation.
3. Game events are an important input, but they cannot be the only thing driving
   the game. Something higher-level, a dispatcher or "master drill", may be needed.
4. Drills are not independent: events processed for drill A can change the
   scheduling of drill B's events or tasks.
5. Today one player is supported. Later several players will play as a team, so
   adding something like a `TeamDispatcher` must be easy.

## How we got here

The backend began as an event-driven pipeline. Each game message passes through
the processor, which detects its type, persists what it means, and may enqueue an
immediate reaction. Examples on `main` are the cases under
`src/modules/processor/handlers/91-enqueueing/`: dumping a full boat, sailing again
after the boat flips, and pausing for fishing sadness. The decider polls persisted
state and keeps schedules in sync, for example location movement, water recovery,
and the hourly weather refresh.

This worked while each reaction depended on one message. It reached its limits on
more complex flows: several steps where one step's outcome selects the next, flows
that span many messages and minutes, and work that must resume after a restart.
Drills came out of that need: a named, selectable, resumable sequence of actions.

The owner still considers drills a good idea. The concern is the implementation,
which turned out more complex than it should be. The owner's hypothesis is that
the initial architecture is part of the cause. Each approach in the retrospective
attached drills to the existing pipeline (a callback on `MessageScheduler`, an
adapter around the coordinator, polling to recover missed notifications) instead
of reshaping the foundation around what drills need.

## Driver 1: game events are input, not the driver

Events from the game are an important source of input data: they are how we learn
what actually happened. They cannot be fully, or solely, responsible for driving
the game. A purely reactive design has no natural place for intent, meaning what
the bot is trying to achieve now and what it should do next. It also has no
natural place for decisions that must happen when no message arrives, such as
timeouts, schedules, fallback, and cooldown expiry.

The owner's idea is a high-level dispatcher above the drills, possibly a "master
drill". Both names are working names. The next proposal should define:

- what the dispatcher owns that drills do not, and whether it is itself a drill
  with the same lifecycle or a different kind of component;
- which inputs it acts on besides game events: clock, schedules, addon controls,
  pauses, and startup;
- how it differs from the Approach 1 coordinator, which already owned startup,
  switching, fallback, schedules, and readiness.

## Driver 2: drills influence each other

Regular drills are not independent. Events processed in the scope of drill A may
change or alter the scheduling of events or tasks that belong to drill B.

The functional requirements already contain such interactions. Each is written as
a special rule rather than as one general concern:

- Scouting, a nonblocking drill, may relocate the boat. The active blocking drill
  must then reconcile its location, and its pending steps may no longer apply.
- A blocking drill that returns to shore or goes to the mine or meadow makes
  scouting's relocation ineligible. Deferred candidates wait for the next location
  change or expire.
- A fishing-police or ban pause delays every drill's work and shifts its deadlines,
  while emergency handling continues. Recent fixes on `main`, such as preserving a
  full-boat return across a police pause, came from this kind of interaction.
- Switching blocking drills does not end an activity already in progress, so the
  replacement depends on what its predecessor started.

The next architecture should treat cross-drill influence as a first-class concern.
A reader should be able to find where one drill's outcome affects another drill's
plan, and which component decides when two drills want conflicting things.
Coupling that exists only through shared state or callbacks makes these effects
hard to see.

## Driver 3: from one player to a team

The bot supports one configured player today. The owner plans to support several
players who play together as a team, not as independent bots that happen to share
a database.

The architecture must make it easy to add something like a `TeamDispatcher` that
coordinates the players. Adding it should not require rewriting drills or the
per-player dispatching beneath it. The first release remains single-player, so
the team layer does not need to be built now, but today's boundaries must not
block it.

Points to settle in the proposal:

- Which state belongs to a player, such as location, occupation, inventory, and
  running drills, and which is shared, such as weather and two-day event perks.
  Approach 4 already treated unaddressed weather as global.
- How players map to Twitch accounts and senders, and whether throttling is per
  account or shared.
- Whether readiness, pauses, and emergency handling are per player or team-wide.
- How the existing rule that scopes ownership, startup readiness, and blocking
  exclusivity to each player extends to decisions that span players.

Concrete team behaviors are not defined yet.

## Working picture

Read together, the drivers suggest layers. Each layer is directed by the one above
it, and every layer can read observed game state:

```text
TeamDispatcher          coordinates players (future)
  Player dispatcher     one per player, the "master drill": intent and arbitration
    Drills              blocking and nonblocking behaviors
      Commands          delivery, pauses, throttling, response matching
Observed game state     built from game events; input to every layer
```

This picture is a starting point for discussion, not an approved design.

## Questions for the next proposal

These extend the open questions in the retrospective:

1. Where does intent live, and what triggers the next action when no game event
   arrives?
2. Is there exactly one path from game events into decisions, and is it easy to
   follow?
3. Where is a cross-drill effect expressed, and who resolves conflicts between
   drills?
4. Can a team layer be added above per-player dispatching without changing drill
   code?
5. Is the design shaped around drills and dispatching, rather than fitted onto the
   existing event pipeline?

Readability remains an acceptance criterion alongside passing tests, as the
functional requirements state.

The [architecture proposal](architecture-proposal.md) answers these questions.
