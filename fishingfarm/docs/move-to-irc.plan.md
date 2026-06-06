# Fishingfarm IRC Migration Plan

## Summary

Move all active runtime work into `fishingfarm`; keep `fisherman/` frozen during the migration, then remove it after the new IRC-based flow is verified.

Target runtime shape:

- `communicator`: Twitch IRC client using `tmi.js`; reads Twitch chat and writes to `communicator.incoming`; reads `communicator.outgoing` and sends chat messages.
- `processor`: one incoming queue, one worker, ordered handler dispatcher.
- `decider`: reads persisted processed messages, decides actions, creates persistent outgoing messages.
- `token-manager`: owns Twitch OAuth credential refresh; package script is named `dev:auth`.

## Key Changes

- Add `tmi.js` to `fishingfarm` and implement secure IRC with:
  - sender username/id: `gazdazubb` / `1392174604`
  - channel/broadcaster username/id: `homkasfishingbot` / `1486257319`
  - `connection.secure = true`
  - incoming filter: enqueue all channel messages except `self` messages from our own client.
  - communicator deduplicates incoming IRC messages by `tags.id`.
  - if no stored Twitch credential exists yet, communicator starts in receive-only mode and outgoing sending stays disabled.
- Replace extension/listener dependency with raw Twitch IRC payloads on `communicator.incoming`:
  - communicator enqueues the raw `tmi.js` callback data: `channel`, `tags`, `message`, and `self`.
  - processor converts raw IRC jobs into the internal envelope before running existing handlers.
  - processor-owned/current fields live inside `transformedEvent`, including `author`, `addressee`, `messageType`, `message`, and generic `meaning`.
- Collapse processor queues into:
  - `communicator.incoming`
  - a single processor worker that converts incoming jobs and calls `HandlersDispatcher.process(...)`.
  - ordered handlers for filter/normalize/validate/detect/persist behavior.
  - keep detector internals as unchanged as possible.
- Add persistent outgoing flow:
  - decider writes an outbox DB row first.
  - decider enqueues the outbox id into `communicator.outgoing`.
  - communicator sends through `tmi.js`, then updates outbox status.

## Config And Storage

`.env` should contain stable config and bootstrap secrets:

- `TWITCH_CLIENT_ID`
- `TWITCH_CLIENT_SECRET`
- `TWITCH_SENDER_USERNAME=gazdazubb`
- `TWITCH_SENDER_USER_ID=1392174604`
- `TWITCH_CHANNEL_USERNAME=homkasfishingbot`
- `TWITCH_CHANNEL_USER_ID=1486257319`
- optional first-run `TWITCH_INITIAL_REFRESH_TOKEN`

Database contains rotating credentials and delivery state:

- `auth_credentials`: one row per provider/account/purpose credential bundle, with access token, refresh token, expiry, scopes, provider, Twitch user id, username, and timestamps.
- `outgoing_messages`: message body/channel/status/attempt count/error/sent timestamp.
- `token-manager` imports the initial refresh token only when no DB credential exists, then refreshes and stores future token values in DB.

## Entrypoints And Scripts

- `dev:communicator` / `start:communicator` run the IRC runtime.
- `dev:auth` / `start:auth` run `token-manager`.
- `dev:processor` and `dev:decider` use the new queue contracts.
- The old listener is kept only as temporary compatibility and still writes into `communicator.incoming`.

## Test Plan

- Run `cd fishingfarm && bun run typecheck`.
- Run `cd fishingfarm && bun run build`.
- Add focused tests or dry-run checks for:
  - token-manager refresh/update behavior with mocked Twitch OAuth response.
  - communicator incoming mapping from `tmi.js` message event to processor ingress job.
  - outgoing outbox status transitions.
  - processor handler chain preserving old detection behavior.

## Assumptions

- `fisherman/` is frozen and should not receive refactor work.
- Module name is `token-manager`; package script name is `dev:auth`.
- Incoming IRC messages should include all channel messages except our own echoed messages.
- Credential bundle storage is preferred over literal one-row-per-token storage.
- The first implementation keeps existing detector and persistence behavior, adapting only the minimum required payload fields.
