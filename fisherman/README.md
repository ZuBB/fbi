# Fisherman addon

The addon renders a manual command panel on the configured Twitch channel and sends
commands to the fishingfarm control WebSocket.

## Environment-specific control socket

WXT selects the socket endpoint from its build mode:

- `bun run dev` loads `.env.development`.
- `bun run build` loads `.env.production`.

Both files define `WXT_CONTROL_WS_URL`. The value must be a complete WebSocket URL,
including the control port and `/control` path.

After changing either environment file, restart the dev process or rebuild and reload
the unpacked extension.
