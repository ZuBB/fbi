# Agent Guide

This repo contains two related projects:

- `fisherman/`: a WXT + React browser extension that observes game chat and sends events to the backend.
- `fishingfarm/`: a Bun + Elysia backend with listener, processor, decider, and control runtimes.

Work from the repo root unless a command explicitly says to run inside a subproject.

## Commands

Backend:

```sh
cd fishingfarm
bun run check
bun run typecheck
bun run build
bun run dev:twitch
bun run dev:bot
```

Extension:

```sh
cd fisherman
bun run compile
bun run build
bun run dev
```

Prefer the narrowest useful verification while developing. For backend-only TypeScript edits, `cd fishingfarm && bun run typecheck` is usually enough. For extension TypeScript edits, use `cd fisherman && bun run compile`.

For every bug fix or new feature that affects `fishingfarm`, finish verification by running `cd fishingfarm && bun run check`, even when narrower checks have already passed. Treat this aggregate check as the final verification gate before reporting the work complete.

## Tests

- Put tests in the nearest `__tests__/` directory instead of colocating `*.test.ts` files beside implementation files.
- Keep shared test helpers beside the code they support when they are imported by multiple `__tests__/` directories.

## Repo Hygiene

- Do not edit generated/runtime folders unless explicitly asked: `node_modules/`, `dist/`, `.wxt/`, `.output/`, `profile/`, `data/`, and log folders.
- Logs under `fishingfarm/logs/` and `old_logs/` are diagnostic samples. Use them as fixtures/context when requested, and delete matching logs only when the user explicitly asks.
- There may be unrelated local changes. Do not revert, stage, or commit them unless the user asks.
- The root `package.json` may be unrelated to the two subprojects. Check before using it.

## Environment Example Files

- Keep each `.env.*.example` file aligned with the environment variables read by the application and its deployment configuration.
- Group related variables by concern, separate groups with a blank line, and add a short comment explaining every variable, including its unit or format when relevant.
- Include keys for credentials, tokens, and other sensitive settings, but always leave their example values empty. Never copy values from `.env`, `.env.*.local`, or another developer's environment.
- Use safe, environment-appropriate example values for non-sensitive settings and keep ports, paths, hosts, and queue prefixes consistent with Compose and documented defaults.
- Preserve meaningful differences between development and production, especially safety switches such as command-sending overrides and migration behavior.
- When auditing examples, inspect only the keys of local env files unless the user explicitly asks to review their values. Run `git diff --check` after editing.

## TypeScript And Imports

- Both projects use ESM.
- `fishingfarm` uses `moduleResolution: NodeNext`; local TypeScript imports should use `.js` extensions.
- Keep types strict and avoid broad `any`.
- Prefer small, local helper functions over broad abstractions unless the surrounding code already uses one.
- Organize every `.ts` file in this order, separating each present section with an empty line:
  1. Imports.
  2. Types.
  3. Constants.
  4. Helper functions, when present.
  5. The file's main function, class, or other primary implementation.

## Backend Architecture

`fishingfarm` has two deployable runtimes:

- `twitch`: owns Twitch authentication, connection, transcript, and outgoing delivery.
- `bot`: owns processor, decider, durable schedule planning, and control.

They share one same-host SQLite database. Redis/BullMQ remains the incoming chat and Ollama job
transport. Run `bun run db:migrate` before either long-running process.

## Drills And The Dispatcher

`AUTOMATION_MODE` selects who drives the game: `legacy` (decider, permanent schedules,
processor reactions) or `dispatcher` (drills). Never run both; see
`fishingfarm/docs/dispatcher-mode.md`.

- `modules/world/`: the read-only `PlayerWorld`, built from the `observations` log. Add new
  evidence there, not in drills.
- `modules/drills/`: one file per drill. A drill may import only `drills/drill.ts`, world types,
  command IDs and results, and plain game data; `bun run drills:check-imports` enforces it.
  Loops are level-triggered: decide from the world, never assume the last command worked.
- `modules/command-slot/`: one command in flight per player, typed reply matching, timeouts,
  and the preconditions table. What may be sent where lives only in `preconditions.ts`.
- `modules/dispatcher/`: lifecycle rules (`lifecycle.ts`), the single priority order
  (`arbitration.ts`), the per-player step loop, and `PlayerControl`, the only way to change intent.

When a command gains a new reply, add the message type to that command's `replies` table in
`shared/protocol/commands/`; an unlisted reply makes the command time out. Dispatcher tests use
the fake game in `modules/dispatcher/__tests__/support/` and never send live commands.

## Database Access

- Use Drizzle's query builder for runtime database queries.
- Use parameterized `sql` tagged fragments for expressions the query builder cannot express clearly.
- Use `sql.raw()` only with compile-time-controlled input; never interpolate runtime values into it.
- Direct `$client` access is limited to database initialization and migration compatibility code. Tests may use it for setup and assertions.
- Run `cd fishingfarm && bun run db:check-access` to verify the boundary.

## Message Type Detectors

Most detector work lives in:

```text
fishingfarm/src/modules/processor/workers/02-message-type-detectors/
```

Shared marker mappings live in:

```text
fishingfarm/src/modules/processor/workers/_message-type-markers.ts
```

When adding a new bot message type:

1. Add the enum value in `fishingfarm/src/shared/protocol/bots-message-type.ts`.
2. If the type is a simple exact marker, add it to `_message-type-markers.ts`.
3. If the type needs message/content checks, add a dedicated `detect-*.detector.ts`.
4. Register dedicated detectors in `02-message-type-detectors/index.ts` before the guarded fallback section.
5. Keep broad marker detectors behind more specific detectors when overlap is possible.
6. If a bot broadcast does not require an addressee, add it to the optional-addressee set in `06-validate-message-addressee.handler.ts`.
7. Run `cd fishingfarm && bun run typecheck`.

For detector ordering, `detectUnknownOriginalTypeDetector` and other fallback-style detectors should stay last.

## Protocol Coupling

The extension and backend both define chat/control protocol shapes:

- `fisherman/src/shared/protocol/`
- `fishingfarm/src/shared/protocol/`

When changing payload fields or message names, check both sides. The extension sends chat payloads; the backend listener accepts them and wraps them into processor envelopes.

## Game Commands

- Never hardcode outgoing game-command text in handlers, services, schedules, or policies.
- Reuse a command definition under `fishingfarm/src/shared/protocol/commands/`.
- If no definition exists, add it to the appropriate command enum and registry before using it.
- Literal command text is allowed in chat fixtures, parser tests, and documentation when it represents observed external text rather than an application-emitted command.

## Extension Notes

The extension runtime is page-scoped:

- `entrypoints/game.content.ts` orchestrates chat observation, overlay mounting, and websocket clients.
- Chat parsing belongs under `fisherman/src/content/chat/`.
- Overlay UI belongs under `fisherman/src/content/overlay/`.
- WebSocket behavior belongs under `fisherman/src/ws/`.

Keep chat observation independent from overlay rendering so one can fail without breaking the other.

## Style

- Follow existing file naming and code style.
- Never nest ternary operators. A ternary expression may contain only one conditional level; use explicit control flow or a helper function for additional branching.
- When a log entry has only one contextual value, pass the value directly instead of wrapping it in a single-property object.
- Keep comments sparse, but add short comments for known overlap/ordering hazards.
- Prefer exact checks for known bot messages. Use prefix/suffix checks only when logs show the value varies.
- When using logs to drive a change, match the actual field shape: `originalEvent.message` and `originalEvent.messageType` are often different.
