import { Elysia, t } from 'elysia';

import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import type { ControlCommand, ControlEvent } from '../../shared/protocol/control.js';
import { ControlEngine } from './control-engine.js';

const logger = createLogger(runtimeConfig.main.name);

type LiveSocket = {
  send(message: ControlEvent): void;
};

export function createMainService() {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();

  const broadcast = (event: ControlEvent) => {
    sockets.forEach((socket) => {
      socket.send(event);
    });
  };

  const app = new Elysia()
    .get('/health', () => ({
      ok: true,
      service: runtimeConfig.main.name,
    }))
    .ws(runtimeConfig.main.websocketPath, {
      body: t.Object({
        type: t.String(),
        action: t.Optional(t.String()),
        payload: t.Optional(t.Any()),
      }),
      open(ws) {
        sockets.add(ws as LiveSocket);
        ws.send(engine.currentState());
        logger.info('Control websocket client connected', { clients: sockets.size });
      },
      message(ws, message: ControlCommand) {
        const events = engine.applyCommand(message);

        events.forEach((event) => broadcast(event));
        ws.send(engine.currentState());
      },
      close(ws) {
        sockets.delete(ws as LiveSocket);
        logger.info('Control websocket client disconnected', { clients: sockets.size });
      },
    });

  let tickTimer: ReturnType<typeof setInterval> | null = null;

  return {
    app,
    async start() {
      app.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });

      tickTimer = setInterval(() => {
        const event = engine.tick();

        if (event) {
          broadcast(event);
        }
      }, runtimeConfig.main.tickIntervalMs);

      logger.info('Main control service listening', {
        host: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
    },
    async stop() {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
    },
  };
}
