# Shore Errands Plan

Status: the first change is built (location rules, `shoreErrand`, claim order,
banking, the stubs). Expeditioning is built on `feat/expeditioning`; see the
[expeditioning plan](expeditioning.plan.md). The scouted-spot return, equipment bump
and boat bump are not started.

## Task

Some actions work only ashore: the bank, buying equipment, boat upgrades, launching
an expedition. A background drill that needs one must be able to:

- **catch the shore**: whenever the player is ashore, for any reason, do the pending
  shore work before a blocking drill takes the player away again;
- **call to shore**: when the work cannot wait, bring a player back from the sea.

`player-dispatcher.ts` must not grow for this.

## What is already there

- `Drill.claimsAvatar` (added for the sea boss, marked `HACK(sea-boss)`). While a
  background run claims, the dispatcher asks it first, does not ask the blocking
  run, and lets it send commands that move the player. The blocking run carries on
  afterwards from what the world shows.
- `preconditions.ts`: what may be sent where. A command that does not fit becomes a
  wait and is asked again on the next step.
- Every game message wakes a step, and the claim is checked on every step. So an
  arrival ashore is noticed at once, whatever caused it: a full boat, a wave, falling
  asleep on the water, a stop, a move typed by hand.

What is missing: shore drills do not use the claim, the bank's commands have no
location rule, and nothing orders or limits several claims.

Seen live on 2026-11-14: banking failed on two players with "The bank refused:
not-at-shore" and sat in "did not answer" back-off on two more.

## Design

### 1. Location rule per command

Add to `PRECONDITIONS`, all `isAt(Shore)`:

- `BankCommands.STATUS`, `DEPOSIT`, `WITHDRAW`;
- `FishingCommands.BOAT_UPGRADE` (its `ACTION_REQUIRES_SHORE` reply already exists);
- the shop and expedition-launch commands, when their drills add them.

Expedition completion gets no rule: the game takes it ashore and at sea.

### 2. The shore errand helper

New file `modules/drills/shore-errand.ts`, one pure function used by every shore
drill:

```ts
type Errand = { step: Step; claims: boolean };

shoreErrand(world, step, { now, urgent }): Errand
// urgent?: (world, now) => boolean, the drill's own rule; asked only at sea
```

| The drill's step | Where the player is | Result | Claims |
| --- | --- | --- | --- |
| not a command | anywhere | the step as is | no |
| a command | ashore, not on a trip | the step | yes |
| a command | at sea, `urgent` | `повернутись` | yes |
| a command | anywhere else | wait "…: waiting for the shore" | no |

A drill computes its step once and passes it through:

```ts
claimsAvatar: (ctx) => shoreErrand(ctx.world, cycleStep(ctx), OPTIONS).claims,
loop: (ctx) => shoreErrand(ctx.world, cycleStep(ctx), OPTIONS).step,
```

This gives the three location layers:

- the game's rule for the command (`preconditions.ts`);
- the drill's default: every step it wraps is shore work;
- a per-step override: a step the drill does not wrap goes out anywhere
  (expedition completion).

Urgency is a function the drill supplies, not a flag, so it can depend on the
world: a boat upgrade may be urgent only once the resources are there, an
expedition launch only while a slot is free.

Limits built into the helper:

- **Hold cap.** Ashore, a claim holds for at most 3 minutes after the landing
  (`world.location.observedAt`). After that the command still goes out with the
  usual background priority; only the hold on the blocking drill ends.
- **No pull during a fight.** An urgent step does not return the player while a
  guild raid is being fought. During a sea boss the game refuses every return, and
  `canReturn` already holds it.
- **Trips are not cut short.** In the mine or meadow the errand waits.

Rule for every shore drill: after a command that brought no usable answer, return a
wait (back-off), not the command again. A wait claims nothing, so the blocking drill
carries on and the errand tries at the next landing. This also bounds repeated
returns for an urgent errand.

### 3. The claim becomes a supported feature

- `arbitration.ts` gets `CLAIM_PRIORITY`, and `orderWithClaims` picks the claimant
  by it instead of by run order:
  `sea-boss`, `boat-bump`, `expeditioning`, `equipment-bump`, `banking`.
  Spending comes before the bank, so the bank deposits what is left.
- Comments and `docs/dispatcher-mode.md` describe the claim as the way a background
  drill takes over the player. The `HACK(sea-boss)` marks on the mechanism go; the
  sea boss drill keeps its own "temporary" note.
- `player-dispatcher.ts` does not change.

### 4. Banking plugs in

- `loop` and `claimsAvatar` go through `shoreErrand`, not urgent. That covers
  `баланс` too, so the balance is not asked at sea and stale by the landing.
- A `not-at-shore` refusal counts as a miss, not a failure: the world was wrong about
  the place, and the run should live.
- The comment about not expecting to be at sea goes.

Result: at sea the drill shows "waiting for the shore"; on any landing it checks the
balance and deposits, or withdraws, before the blocking drill sails.

### 5. Stubs for the drills that will use it

In `empty.drills.ts`, `implemented: false`, listed in the registry and in
`CLAIM_PRIORITY`, each with a comment on how it will plug in:

| Drill | Id | Shore work | Urgent |
| --- | --- | --- | --- |
| Expeditioning (exists) | `expeditioning` | launch; completion is not wrapped | yes |
| Equipment bump | `equipment-bump` | buy the next cooldown gear | no |
| Boat bump | `boat-bump` | `човен покращити` | yes |

The overlay lists only blocking drills, so the extension needs no change beyond its
test fixture if it enumerates drill ids.

## Tests

- `drills/__tests__/shore-errand.test.ts`: the table above, the hold cap, no pull
  during a raid, no claim on a trip.
- `drills/__tests__/banking.drill.test.ts`: waits at sea, claims ashore, no claim in
  back-off, `not-at-shore` is a miss.
- `dispatcher/__tests__/shore-errands.simulation.test.ts`, with the fake game and
  aggressive fishing running:
  - full boat → return → balance and deposit → only then `виплисти`;
  - a wave push ashore → the same;
  - a deposit maturing at sea waits and is withdrawn at the next landing;
  - an unanswered bank command releases the player;
  - a stop is not held by a claim.
- Arbitration: the claimant follows `CLAIM_PRIORITY`; the sea boss wins over banking.
- Preconditions: bank and boat upgrade only ashore.

The urgent path is tested at the helper level now and in a simulation once the first
urgent drill exists.

## Rollout

1. **This change**: sections 1 to 5, tests, docs. No migration. Merging restarts the
   live bot; failed banking runs start again with it.
2. **Scouted-spot return** (separate change, below).
3. **Equipment bump**, **Expeditioning**, **Boat bump**: one change each. Each needs
   its own game research first: commands, replies, levels, prices.

## Follow-up: scouted-spot return

Facts (2026-11-14): a scouted spot survives `повернутись` + `виплисти`; the three
commands back to the new spot take about 5 s; a return loses the current spot.

So with a live scouted spot and a nearly full boat, it pays to empty the boat first
and take the new spot with an empty one. This is a fishing tactic, not an errand:

- `drills/scouting/spot-return.ts`: a pure `spotReturnAt(world, now)`. It answers
  when the player is at sea, a scouted spot is live, the boat is at least 80% full,
  and no fight is on. The time is 45 s before the spot expires, which leaves room for
  the return, about fifteen errand commands, the sail and the relocation.
- Aggressive fishing returns at that time ("Empty the boat before the new spot").
  Until then it fishes as usual.
- Scouting does not relocate while that time is set. After the return the boat is
  empty, the time is gone, and it relocates as it does today.
- Shore errands ride along through the claim.
- Scouting's 20 s pause before a relocation (`RELOCATION_DELAY_MS`) goes. It dates
  from before the command slot and was meant to let a fishing command land first.
  The slot now sends one command at a time and waits for its reply, so nothing can
  overlap. Without it, a spot worth taking is taken about 2 s after it is scouted,
  and the only reason left to hold a relocation is the planned return above.

Open for tuning: the 80% threshold and the 45 s margin.

## Not covered

- A bank reserve for a coming purchase. Priority order is enough until the equipment
  drill knows the next price.
- Errands that need the sea. The helper is about the shore; a second place would
  make the place a parameter.
- A player idle at sea with no blocking drill: only urgent errands bring it back.
