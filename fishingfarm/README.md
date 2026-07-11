# Fishingfarm

## Control WebSocket environment

The control WebSocket listens on `CONTROL_WS_PORT`. Local and production examples are
provided in `.env.development.example` and `.env.production.example`; copy the relevant
file to the environment file used by the runtime and keep its value aligned with the
addon's `WXT_CONTROL_WS_URL`.

Development defaults to `APP_ENV=development`, `APP_HOST=127.0.0.1`, and port `8082`.
Production should set `APP_ENV=production`, bind the required `APP_HOST`, and explicitly
set `CONTROL_WS_PORT`.

To start the development server:

```bash
bun run dev
```
