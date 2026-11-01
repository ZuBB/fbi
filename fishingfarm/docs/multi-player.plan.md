# Multi-Player Plan

## Goal

Run the main account (`@gazdazubb`) and up to six bot accounts in the `homkasfishingbot`
channel. Each player has its own Twitch credentials, connection, send throttle, and drills.
Players and credentials live in the database and are added one at a time with a script.

## Agreed decisions

- A player is identified as `@login`, lowercase, everywhere (for example `@gazdazubb`). The
  Twitch user ID is stored next to it because the Twitch API and credentials need it.
- `@gazdazubb` is the main player. Its connection reads chat, and control requests without a
  `playerId` go to it.
- Credentials go into the database: each player's tokens and the app's client ID and secret.
  The bot accounts are not real people, so plain storage in SQLite is acceptable.
- The channel login and user ID become constants in `src/shared/constants/chat.ts`.
- Legacy automation mode is removed. The dispatcher and drills are the only automation.
- Multi-player work starts only after legacy mode is gone and token handling is fixed.

## Findings that shape the plan

### The 2026-10-19 token revocation

- Twitch revoked the access token and the refresh token together at about 18:08 CEST, 2h47m
  into the access token's life. Nothing in the code refreshed or revoked anything in between.
  This matches a Twitch security action after a login from another location.
- It was not a race or a lost rotation. This app is a confidential client, and its refresh
  token never rotates: the same refresh token was valid from June to October, and the new
  one has not changed after six refreshes.
- The code made the outage worse:
  - Reconnects reused the dead access token for 68 minutes, because only the local
    `expires_at` is checked.
  - The dead refresh token was then retried about 290 times in an hour.
  - Twitch's error message was thrown away; only `HTTP 400` was logged.
  - `/oauth2/validate`, which Twitch requires at startup and hourly, is never called.
  - A refresh failure at startup kills the twitch runtime.
- The chat library needs no change. It already takes a token callback and reports
  `Login authentication failed` as a non-transient error that the app listens to.

### What is already per player

- The `players` table, one `PlayerDispatcher` and `CommandSlot` per player, and `player_id`
  on observations, command executions, drill runs, player settings, and outgoing commands.
- The 30-second duplicate-message rule is already checked per account.
- `auth_credentials` can already hold one row per Twitch user.
- `inventory`, `goods`, and fishing-police addressees already use the `@login` form.

### What is still single-player

- `runtimeConfig.chatter.senderUsername` and `senderUserId` are hardcoded in
  `src/shared/config/runtime.ts`. About half of their uses are in legacy-only code.
- The twitch runtime has one connection, one token service, and one global send throttle
  (`last_attempt_at`).
- Scheduler pauses are global.
- Buffs, location lifecycle, and the buff projection have no player column.

## Phase 1: Remove legacy mode

Independent of Phase 2; the two can be developed in parallel.

1. **Retire legacy data in a migration.**
   - Cancel pending legacy rows in `outgoing_commands`: the `timed` and `ordinal` lanes and
     the legacy series (hourly weather, continuous scout and fishing, water recovery, scout
     relocation). This replaces `dispatcher/legacy-retirement.ts`.
   - Drop the dead and legacy-only tables: `timed_series_state`, `outgoing_messages`,
     `emergency_outgoing_messages`, and `occupation_snapshots`. Drop `scheduled_actions`, since
     maintenance plans go too.
   - Delete legacy `inventory` rows: `player-water-position`, `command-response:*`, and
     `location-scout-candidate`.
   - Update the baseline lists and repair code in `src/infra/db/migrate.ts`. Otherwise its
     startup schema check fails on the dropped tables.
2. **Move what the dispatcher still uses out of `modules/decider/`.**
   - Fishing-police answering (`decider/police-question/**`): answer scheduling on the
     emergency lane, confirmation after send, and the expiry of unanswered questions. Move
     these into `modules/fishing-police/`.
   - `rebuildBuffProjections`: move it into a small projection service. The world reads its
     output to compute cooldowns.
   - Keep `DECIDER_POLL_INTERVAL_MS` for that poller and fix its comment.
3. **Delete the legacy code.**
   - The rest of `modules/decider/` and `runtime/startup-routines.ts`.
   - The three processor cases gated by `legacyReactions`: full-boat dump, flipped-boat
     sail, and state refresh.
   - The processor projections only legacy code reads: water position, occupation
     snapshots, and command-response state. Also the unregistered `verify-current-buffs`.
   - The timed and ordinal lanes in `MessageScheduler`, along with `meetsPositionRequirement`
     and `wasCommandDeliveryAttemptedRecently`. Also the timed and ordinal queues.
   - `OutgoingMessagesRepository` and `OccupationSnapshotsRepository`.
   - The legacy `chat.command` path in `control-service.ts`. `chat.command` goes through the
     command slot only, and `drills` becomes a required dependency.
4. **Make the dispatcher unconditional.**
   - Remove `AUTOMATION_MODE` and `legacyReactions` from config, runtime, and processor.
   - Remove `AUTOMATION_MODE` from both env example files.
5. **Update tests.**
   - Delete the legacy tests.
   - Move the fishing-cooldown and relocation-policy tests next to the real modules.
   - Trim the legacy cases from the message-scheduler, migrate, control-service, and
     location-buffs tests.
6. **Update docs.**
   - `AGENTS.md` and `README.md`.
   - Rewrite `docs/dispatcher-mode.md` as the description of how the bot runs.
   - Rewrite `docs/decider-scheduling.md` as an outbox-and-pauses doc, or delete it.
   - Mark M2 done in the architecture proposal.

Done when `bun run check` passes and a dev run in dry-run mode starts the Initial drill and
then the fallback drill.

## Phase 2: Token handling

Still single-player; Phase 3 generalizes it per player.

1. **One token service per account.**
   - The chatter and the token manager share a single service per account.
   - A refresh already in flight is reused, not started a second time.
   - Re-read the row before refreshing, and write with
     `UPDATE … WHERE refresh_token = :old`, so a slower refresh can never overwrite a
     newer token.
2. **Classify refresh failures by Twitch's response body, and log that body.**
   - `400 Invalid refresh token` sets the credential to `needs_reauth`. Stop refreshing and
     reconnecting that account, log one clear error naming the re-auth command, and send a
     control event.
   - Network errors and 5xx back off exponentially.
3. **Validate the token.** Call `/oauth2/validate` at startup and hourly. A 401 forces one
   refresh.
4. **React to IRC auth failures.** On `Login authentication failed`, force a refresh even
   if `expires_at` says the token is fresh. If that refresh is refused, mark the credential
   `needs_reauth`.
5. **Smaller fixes.**
   - Add a fetch timeout and validate the response shape.
   - Log the expiry, the scopes, and whether the refresh token changed, without values.
   - Log under the `token-manager` scope.
6. **Startup no longer dies on a refresh error.**
   - Network errors retry with backoff.
   - `needs_reauth` leaves the runtime running; with several players, the others continue.
7. **Add tests.** The token manager and token service have none today.
8. **Clean up local files, with your OK.**
   - The old `CODE`, `ACCESS_TOKEN`, and `REFRESH_TOKEN` block in `.env`.
   - The dead refresh token in `.env.production.local` and in the prod database.
   - Add `fishingfarm/token` and `fishingfarm/keys` to `.gitignore`.

Done when tests cover a revoked refresh token, a revoked access token, a network failure,
and concurrent refreshes, and `bun run check` passes.

## Phase 3: Players and credentials in the database

Needs Phases 1 and 2.

1. **Schema and data migration.**
   - `players`:
     - `id` (`@login`, primary key)
     - `twitch_user_id` (unique)
     - `is_main` (unique where true)
     - `enabled`, `created_at`, `updated_at`
     - Drop `twitch_login`, which duplicates `id`.
   - `auth_credentials`:
     - `player_id` (references `players.id`)
     - `status` (`active` or `needs_reauth`), `last_error`, `validated_at`
     - Unique on provider, purpose, and player.
   - New `auth_clients` table: `provider`, `client_id`, `client_secret`, `updated_at`.
   - Data:
     - Rewrite the existing player `1392174604` as `@gazdazubb` with `is_main`.
     - Rewrite `player_id` in observations, command executions, drill runs, player
       settings, outgoing commands, and the credential row.
2. **Scripts in `fishingfarm/package.json`.**
   - `bun run twitch:app`: prompts for the client ID and secret and stores them.
   - `bun run players:add @nick [--main]`:
     1. Looks up the Twitch user ID with an app access token.
     2. Runs the device code flow: it prints the `twitch.tv/activate` link and code, which
        you open in a browser logged in as that account.
     3. Checks that the authorized user is `@nick`.
     4. Stores the player and the credential.
     - Running it again for an existing player re-authorizes that player. This is the
       recovery path after a revocation.
   - `bun run players:list` shows each player's status.
   - `bun run players:enable @nick` and `bun run players:disable @nick`.
   - In Docker, these run through the `migrate` service with `docker compose run --rm`.
3. **Replace the hardcoded identity.**
   - Remove `senderUsername` and `senderUserId`. The main player and the player list come
     from `PlayersRepository`.
   - Add the channel login and user ID as constants.
   - The surviving checks of the form "is this addressed to us" become "is this addressed
     to one of our players", and they act for that player. They live in the fishing-police
     cases, the fishing-sadness pause, location buffs, the buff rebuild, and the scheduler's
     duplicate rule.
4. **Remove Twitch secrets from env.**
   - Remove `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, and `TWITCH_INITIAL_REFRESH_TOKEN`
     from config and the example files.
   - You remove the leftover keys from your local env files: those three, plus
     `TWITCH_SENDER_*`, `TWITCH_CHANNEL_*`, and `TEMPORARY_RESOURCE_CYCLE`, which nothing
     reads.
   - Document the device-flow procedure in `docs/keys.md`.

Done when the bot runs exactly as before with `@gazdazubb` loaded from the database, and
`bun run check` passes.

## Phase 4: One connection and one throttle per player

Needs Phase 3.

1. **Twitch runtime.**
   - Start one chat connection per enabled player with an active credential.
   - Only the main player's connection feeds incoming chat. The others join but drop what
     they receive; otherwise every message would be processed once per player.
   - A dead connection or a `needs_reauth` credential affects only that player.
2. **Scheduler.**
   - `claimNext` takes a player.
   - The 1-second throttle is kept per player instead of in the global `last_attempt_at`.
   - `outgoing_commands.player_id` becomes required; police answers carry the addressed
     player.
   - Each player's send loop claims only that player's rows, so N players can send N
     messages per second.
3. **Pauses.**
   - `scheduler_pauses` gains an optional `player_id`. A police question or fishing sadness
     pauses only the addressed player.
   - Restart pauses stay global.
   - Each player dispatcher reads its own pauses plus the global ones.
4. **Twitch refusals.**
   - `msg_requires_verified_phone_number`, `msg_verified_email`, and similar notices arrive
     on the sending player's connection.
   - They mark the command rejected, pause that player until you act, and log once.
5. **Staggered startup.** Start each player's Initial drill a few seconds after the
   previous one.
6. **Tests.** Use the fake transport with two players:
   - Both send within the same second.
   - One player's pause or refusal does not block the other.
   - Incoming chat is processed once.

## Phase 5: Per-player game state

Needs Phase 3. Can be developed alongside Phase 4.

1. **Add a player column.** Buffs, consumables, location lifecycle and history, and the buff
   projection get one, and the world readers filter by player.
2. **Keep shared facts shared.** Weather and the two-day event stay global. Scouted spots
   are per player: the game only relocates a player to a spot that player scouted.
3. **No default drills.** After Initial, no player starts a drill by itself; every drill is
   started from the overlay (default 2 below, since superseded).
4. **Check every world reader** for remaining global state.

## Phase 6: Bring the bots online

1. Add one bot with `players:add` and watch it for a day.
2. Then add the rest one at a time.
3. Watch for verification refusals. One phone number verifies at most five accounts, and
   channel bans can spread across accounts that share a phone number or email.

## Defaults taken for the open questions

1. **Maintenance one-time plans are deleted** with legacy mode, together with
   `scheduled_actions` and the timed lane. The last plan ran on 2026-08-20 and none are
   pending.
2. **No drill starts by default.** The fallback drill and the adoption of Scouting and
   Intelligence were removed: the overlay starts every drill for every player. Weather and
   events are shared, so Intelligence is needed on one player only, and Guild XP mining
   needs no scouting.

   **Superseded on 2026-11-01.** Every implemented background drill now starts by itself
   after Initial, on every player; blocking drills are still started only by hand. See
   [dispatcher mode](dispatcher-mode.md#what-happens-on-start).
3. **A police question or fishing sadness pauses only the addressed player.** Restart
   pauses stay global.

## Implementation notes

Where the implementation differs from the plan above:

- `auth_credentials` stays keyed by the Twitch user ID, which `players.twitch_user_id`
  holds; it has no `player_id` column.
- `players` keeps `twitch_login` next to the `@login` ID, because the replayable dispatcher
  migration indexes it. The rewrite to `@login` IDs, the per-player buff columns, and the
  per-player `buffs_projection` view are migration repair code, not SQL migrations, so a
  rebuilt migration ledger can still replay.
- A per-player pause is stored as `reason:@login` with a `player_id` column; a pause without
  a player holds everyone.
- A Twitch refusal pauses the player for an hour rather than until someone acts, so it
  recovers by itself once the cause is fixed.
- Game messages addressed to someone who is not one of our players no longer change buffs,
  consumables, or locations. Before, anyone cooking in the channel shortened the main
  player's computed fishing cooldown.

## Out of scope

- Team coordination (`TeamDispatcher`).
- Per-player drill controls in the overlay. Control requests already accept `playerId`.
- The demo `ControlEngine`.
- Sending through the Helix chat API instead of IRC. Helix would report refusals
  synchronously, but it would replace the delivery and acknowledgement code that IRC
  sending relies on today.
