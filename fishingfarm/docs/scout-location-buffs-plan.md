# Scout Location Buffs

## Summary

Scout results can reveal temporary buff-providing water locations. Parse those results, decide whether relocation is worthwhile, enqueue `пересунутись` when appropriate, and persist buffs only after the bot confirms arrival.

Movement rules, evaluated in order:

1. No location history: move unconditionally.
2. Current location expired: move unconditionally.
3. Current location expires within ten minutes, inclusive: move unconditionally, even if the candidate is worse.
4. Otherwise, compare weighted scores and move when the candidate is equal or better.

The game allows relocation for approximately three minutes after scouting. This is documented near the urgent enqueue logic but is not persisted or enforced as a scheduler deadline.

## Data Model

### `current_buffs`

Columns: `id`, `buff_source`, `buff_type`, `buff_value`.

- Generic current-value snapshot for all buff sources.
- Use `location` for water-location buffs.
- Enforce uniqueness on `(buff_source, buff_type)`.
- Keep location rows out of `buffs_snapshot`.
- Derive the latest active location's buffs from history in `buffs_projection`.
- Apply the two-hour validity boundary when querying the projection.

### `scouted_spots_history`

Columns: `id`, `spot_name`, `buffs`, `started_at`, `status`.

- Authoritative persisted history for scouting and location occupancy.
- Each scout or arrival is one row; `buffs` contains the complete `LocationBuff[]` JSON array.
- Location buffs naturally expire two hours after confirmed arrival.
- Statuses are `scouted`, `ignored`, `active`, `expired`, and `left`.
- Preserve completed history rows.

Readers derive effective state from the latest activated history group without mutating it. A group remains effective only while `started_at + 2h` is in the future. Write paths reconcile stale statuses; scouted groups become ignored after three minutes without confirmation when the next location write occurs.

## Parsing

- Continue using `🗺️ → INTELLIGENCE_RESULT` detection.
- Parse candidate spot name, optional emoji, one or more buffs, and optional seed information.
- Parse seeds for structured meaning only; do not persist or score them.
- Map `рідкісність → rareness`, `кулдаун → cooldown`, and `хутро → money`.
- Store cooldown reductions as positive benefit magnitudes.
- Persist malformed chat messages normally, but do not automate results with missing or unknown buffs.
- Parse `⚓ ... переміщується на <spot> (...)! Бонус активний!` independently and treat it as the authoritative activation message.

## Movement Policy

For the latest location history, calculate:

- `naturalExpiry = started_at + 2h`
- `remainingTime = naturalExpiry - decisionTime`

Decision branches:

- No history, expired/left history, or `remainingTime <= 0`: move unconditionally.
- `0 < remainingTime <= 10 minutes`: move unconditionally and bypass scoring.
- `remainingTime > 10 minutes`: compare location buffs using:
  - `cooldown = 1`
  - `rareness = 0.6`
  - `money = 0.2`
  - Score = sum of `buff_value × weight`.
  - Cooldown counts only up to `100 × (1 − 60 s / C)`, where `C` is the fishing cooldown from every non-location buff. Past that, fishing already sits at its 60 s minimum.
- Move when candidate score is greater than or equal to current score.
- Ignore zero-valued buffs and buffs from ship, rod, house, or other sources.

Immediately prepend qualifying relocation commands to the urgent scheduler. Discovery, enqueueing, and command delivery must not activate buffs.

## Arrival and Expiration

On confirmed arrival, atomically:

1. Mark previous active history rows as `left`.
2. Reset all current `location` values to zero.
3. Update confirmed current buff rows to their new values.
4. Promote the matching scouted group to `active` and reset its `started_at` to the confirmation time, or insert an active group when no candidate matches.

On natural expiration:

1. Mark the active history group as `expired`.
2. Reset all current location values to zero.

## Verification

- Migration creates stable zero-valued location rows.
- Arrival updates current rows without changing their IDs.
- Absent buff types reset to zero.
- Expiration ends history and resets current values.
- Restart recovery restores active values from history.
- No-history, expired, and near-expiry cases move unconditionally.
- Weighted comparison runs only with more than ten minutes remaining.
- Better and equal candidates move; worse candidates remain ignored outside the near-expiry window.
- All supplied scout and confirmation message variants parse correctly.
