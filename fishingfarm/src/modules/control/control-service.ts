import { Elysia, t } from 'elysia';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ControlCommand, ControlEvent } from '../../shared/protocol/control.js';
import type { LoggerInstance } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import { ControlEngine } from './control-engine.js';

type LiveSocket = {
  send(message: ControlEvent): void;
};

type ControlServiceOptions = {
  logger: LoggerInstance;
};

type ControlAppHandle = {
  stop(): Promise<unknown>;
};

export function createControlService({ logger }: ControlServiceOptions): ServiceLifecycle {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();
  let app: ControlAppHandle | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;

  const broadcast = (event: ControlEvent) => {
    sockets.forEach((socket) => {
      socket.send(event);
    });
  };

  return {
    async start() {
      if (app) {
        return;
      }

      const nextApp = new Elysia()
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

      nextApp.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
      app = nextApp;

      tickTimer = setInterval(() => {
        const event = engine.tick();

        if (event) {
          broadcast(event);
        }
      }, runtimeConfig.main.tickIntervalMs);

      const address = runtimeConfig.host + ':' + runtimeConfig.main.port;
      logger.info(`Main control service listening at ${address}`);
    },
    async stop() {
      if (tickTimer) {
        clearInterval(tickTimer);
        tickTimer = null;
      }

      sockets.clear();

      if (app) {
        await app.stop();
        app = null;
      }
    },
  };
}
