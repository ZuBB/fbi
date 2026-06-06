import { Elysia, t } from 'elysia';

import { runtimeConfig } from './shared/config/runtime.js';
import { createLogger } from './shared/services/logger.js';
import type { ControlCommand, ControlEvent } from './shared/protocol/control.js';
import { ControlEngine } from './modules/control/control-engine.js';

const logger = createLogger(runtimeConfig.main.name);

type LiveSocket = {
  send(message: ControlEvent): void;
};

async function bootstrap() {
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

  app.listen({
    hostname: runtimeConfig.host,
    port: runtimeConfig.main.port,
  });

  const tickTimer = setInterval(() => {
    const event = engine.tick();

    if (event) {
      broadcast(event);
    }
  }, runtimeConfig.main.tickIntervalMs);

  logger.info('Main control service listening', {
    host: runtimeConfig.host,
    port: runtimeConfig.main.port,
  });

  const shutdown = async () => {
    clearInterval(tickTimer);
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((error) => {
  console.error('[main] bootstrap failed', error);
  process.exit(1);
});
