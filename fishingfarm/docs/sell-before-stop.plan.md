# Sell Before Stop Plan

Status: not started. Active mining and active gathering send `стоп` straight away
for now.

## Task

`стоп` ends a mine or meadow trip early, and the player keeps only half of what the
trip has minted so far. When active mining or active gathering is stopped, by hand
or by a switch to
another blocking drill, it should first sell what the trip has minted, and only then
send `стоп`. The sale is unplanned: one round per sale group, outside the groups'
own clocks.

## Why it is not a small change

A drill's stop is a fixed command list (`Drill.stop`). Stopping a blocking run moves
it to `DrillPhase.Stop` (`lifecycle.ts`, `beginStop`), and from then on the
dispatcher only sends that list (`run-steps.ts`, `nextStep`):

- the drill's `loop` is not asked any more;
- every result in the stop phase just moves the list's cursor on (`applyResult`),
  and `onResult` never sees it;
- the run is stopped as soon as the cursor passes the end of the list
  (`finishStopSequences`).

So a drill has no way to send its own commands before the stop list.

## Possible plan

1. **Drill contract.** Add an optional `unwind` hook for blocking drills, and a new
   phase, `DrillPhase.Unwind`, between `Loop` and `Stop`.
   - `beginStop` moves a run whose drill has `unwind` to `Unwind` instead of `Stop`.
     The run is `Stopping` in both phases, so a queued switch still waits for it.
   - In `Unwind`, `nextStep` asks `unwind` like `loop`. Its commands keep the usual
     preconditions, unlike the stop list.
   - Results issued in `Unwind` go to `onResult`, which is also told the phase, so
     the drill can tell an unwind round from a loop round.
   - When `unwind` returns done, the run moves to `Stop` with the cursor at 0, and
     the stop list goes out as today.
   - A fail step, a thrown error, or a failure from `onResult` during `Unwind` also
     moves on to `Stop`. The player must never be left without `стоп`.
   - `finishStopSequences` only finishes runs in `Stop`.
   - Drills without `unwind` behave exactly as today.
2. **The active trip drills' unwind** (`drills/active-trip/`, shared by active
   mining and active gathering).
   - Away, in the mine or the meadow, with the trip's inventory noted (stages
     `Trip` and `Sell`): finish the sales of the round under way, then run one
     round per group in the closing order (regular, seeds, extended), as after a
     normal return. Then return done.
   - Anywhere else, or before the inventory is noted: return done at once.
   - The round machinery can stay as it is: an unwinding run picks closing rounds
     the way a run that is out of the mine does.
3. **Tests.**
   - Dispatcher: `unwind` runs before the stop list, its results reach `onResult`,
     and a failure still sends `стоп`. A switch waits for the unwind.
   - Drill decisions for each stage when unwinding.
   - A simulation that stops active mining mid-trip and expects `інв`, the sales,
     and then `стоп`.
4. **Docs.** "Controlling drills" in `dispatcher-mode.md`: a stop may sell first.
   The Active mining and active gathering section.

## Open points

- A stop takes longer: up to three `інв` and their sales before `стоп`.
- The sea boss drill sends its own `стоп` when a boss appears, so that interruption
  still loses half the trip. Covering it means changing that drill too, which is a
  `HACK(sea-boss)` stand-in for a team-level interrupt and resume.
