# Fishingfarm

## Control WebSocket environment

The control WebSocket listens on `CONTROL_WS_PORT`. Local and production examples are
provided in `.env.development.example` and `.env.production.example`; copy the relevant
file to the environment file used by the runtime and keep its value aligned with the
addon's `WXT_CONTROL_WS_URL`.

Development defaults to `APP_ENV=development`, `APP_HOST=127.0.0.1`, and port `8082`.
Production should set `APP_ENV=production`, bind the required `APP_HOST`, and explicitly
set `CONTROL_WS_PORT`.

Run migrations, store the Twitch app credentials and at least one player once (see
[docs/keys.md](docs/keys.md)), then start the two development runtimes in separate terminals:

```bash
bun run db:migrate
bun run twitch:app
bun run players:add @login --main
bun run dev:twitch
bun run dev:bot
```

The Twitch runtime owns authentication, connection recovery, the weekly human-readable chat
transcript, and outgoing delivery. The Bot runtime owns processing, the drill dispatcher,
fishing-police answers, and the control WebSocket. Both must use the same local SQLite file and log root.

Plain-text logs use Warsaw timestamps and rotate into weekly directories:

```text
${LOG_DIR}/logs-YYYY-Www-started-at-MMMDDTHH:mm:ss.sss/chat.log
${LOG_DIR}/logs-YYYY-Www-started-at-MMMDDTHH:mm:ss.sss/bot.log
${LOG_DIR}/logs-YYYY-Www-started-at-MMMDDTHH:mm:ss.sss/migration.log
${LOG_DIR}/logs-YYYY-Www-started-at-MMMDDTHH:mm:ss.sss/twitch.log
```

When running locally in development, application logs are also mirrored to stdout. The natural
chat transcript remains exclusive to `chat.log`. Docker runs remain file-only.
