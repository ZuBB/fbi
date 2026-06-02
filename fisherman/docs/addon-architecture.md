# Browser Addon Architecture

## Goal

Build a WXT-based browser addon for the game with two independent runtime flows:

1. Observe in-game chat and forward chat events to backend server A over WebSocket.
2. Render a permanent expandable overlay panel that controls the bot through backend server B over a separate WebSocket.

These flows should stay logically separate even when they live in the same browser tab.

## Recommended WXT Shape

### 1. Content script is the main runtime

Use one game-targeted content script as the page orchestrator.

Why:

- It can read the game DOM.
- It can inject UI directly into the page.
- It can keep both WebSocket connections scoped to the game tab/session.
- It avoids relying on an MV3 background worker for long-lived page-specific sockets.

Suggested entrypoint:

- `entrypoints/game.content.ts`

Responsibilities:

- start chat capture
- mount the overlay UI
- create and own both WebSocket clients
- coordinate local state between chat pipeline and control panel

### 2. Overlay UI should use a Shadow Root UI

Use WXT's `createShadowRootUi(...)` from the content script.

Why:

- the game page's CSS is less likely to break our panel
- our panel styles are less likely to leak into the game
- it is the safest default for a permanent floating toolbar

Suggested behavior:

- mounted to `body`
- fixed position
- very high `z-index`
- collapsed by default, expandable on click

### 3. Background stays thin

Keep `entrypoints/background.ts` minimal at first.

Good uses:

- extension install/update hooks
- shared config defaults in storage
- optional debug logging
- optional future cross-tab coordination

Avoid putting the two main WebSocket sessions here unless we later have a strong reason.

### 4. Optional main-world bridge

If chat messages are visible in normal DOM, the content script can read them directly.

If the game keeps chat data inside page JavaScript objects, custom events, or framework internals that are not visible from the extension's isolated world, add:

- `entrypoints/game-main-world.ts` using `defineUnlistedScript(...)`
- inject it from the content script with `injectScript(...)`
- relay data back with `window.postMessage`

This keeps the privileged extension logic in the content script while only using the main-world bridge for page-only access.

## Runtime Design

### Flow A: chat forwarding

1. Detect new chat messages.
2. Normalize them into an internal event shape.
3. Send them to the chat WebSocket client.
4. Reconnect with backoff if server A disconnects.
5. Optionally buffer a small number of unsent events during reconnect.

Suggested event shape:

```ts
type ChatEvent = {
  type: 'chat-message';
  channel?: string;
  author?: string;
  text: string;
  timestamp: number;
  tabId?: number;
  characterName?: string;
};
```

### Flow B: bot control panel

1. Mount floating UI from the content script.
2. Show connection state for backend server B.
3. Let user send commands such as start, stop, pause, resume, or custom actions.
4. Receive status updates from the control WebSocket and reflect them in the panel.
5. Keep the panel visible regardless of page rerenders.

Suggested control messages:

```ts
type ControlCommand =
  | { type: 'bot.start' }
  | { type: 'bot.stop' }
  | { type: 'bot.pause' }
  | { type: 'bot.resume' }
  | { type: 'bot.action'; action: string; payload?: unknown };

type ControlEvent =
  | { type: 'connection.state'; state: 'connecting' | 'open' | 'closed' | 'error' }
  | { type: 'bot.state'; state: string; details?: unknown }
  | { type: 'bot.log'; level: 'info' | 'warn' | 'error'; message: string };
```

## Proposed File Layout

```text
entrypoints/
  background.ts
  game.content.ts
  game-main-world.ts         # only if needed
  popup/                     # optional dev/debug UI

src/
  content/
    bootstrap/
      start-addon.ts
    chat/
      observe-chat.ts
      parse-chat-message.ts
    overlay/
      mount-overlay.tsx
      OverlayApp.tsx
      overlay.css
    bridge/
      page-bridge.ts         # postMessage bridge if main-world script is used
    state/
      session-store.ts
  ws/
    base-websocket.ts
    chat-socket.ts
    control-socket.ts
  shared/
    protocol/
      chat.ts
      control.ts
    config/
      targets.ts
```

## Ownership Boundaries

### Chat subsystem

- knows how to detect and parse chat
- knows nothing about React UI
- writes to chat socket only

### Overlay subsystem

- knows how to render panel state and user controls
- talks only to control socket and shared local store
- does not parse chat DOM

### WebSocket layer

- one reusable base client for reconnect/backoff/heartbeat
- two concrete clients with different URLs and message schemas

This separation matters because the two backends may evolve independently.

## State Model

Use one small shared in-tab store for:

- chat socket status
- control socket status
- latest bot status
- overlay expanded/collapsed state
- optional diagnostics

Keep it lightweight. A simple custom store or React state plus a tiny event emitter is enough at this stage.

## Failure Handling

- If chat socket fails, chat capture should continue and either drop or buffer a limited number of messages.
- If control socket fails, the overlay should stay visible and show degraded status.
- If the overlay crashes, chat forwarding should still keep running.
- If the game DOM changes, only the chat observer should need adjustment.

## First Implementation Steps

1. Narrow `matches` to the real game URL pattern.
2. Replace the starter `content.ts` with a game-specific content script.
3. Mount a minimal Shadow Root toolbar with hardcoded buttons.
4. Add a reconnecting control WebSocket client and wire the buttons to it.
5. Add chat observation with a `MutationObserver`.
6. Add the second WebSocket client for chat forwarding.
7. Only add a main-world bridge if direct DOM observation is not enough.

## Assumptions

- The addon is intended to run on one or more known game URLs.
- The overlay is needed inside the page itself, not in the extension popup.
- The two WebSocket endpoints are intentionally separate and should remain separate in code.
- The browser addon is page-scoped, so tab-local sockets are preferable to global background-owned sockets.

## WXT References

- Content scripts: https://wxt.dev/guide/essentials/content-scripts.html
- Content script UI: https://wxt.dev/guide/key-concepts/content-script-ui.html
- `createShadowRootUi`: https://wxt.dev/api/reference/wxt/utils/content-script-ui/shadow-root/functions/createshadowrootui
- `defineBackground`: https://wxt.dev/api/reference/wxt/utils/define-background/functions/definebackground
