import { Elysia, t } from 'elysia';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ControlCommand, ControlEvent } from '../../shared/protocol/control.js';
import type { LoggerInstance } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { ControlEngine } from './control-engine.js';

type LiveSocket = {
  send(message: ControlEvent): void;
};

type ControlServiceOptions = {
  logger: LoggerInstance;
  scheduler: MessageScheduler;
};

type ControlAppHandle = {
  stop(): Promise<unknown>;
};

export function createControlService({ logger, scheduler }: ControlServiceOptions): ServiceLifecycle {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();
  let app: ControlAppHandle | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;

  const broadcast = (event: ControlEvent): void => {
    sockets.forEach((socket): void => {
      socket.send(event);
    });
  };

  return {
    async start(): Promise<void> {
      if (app) {
        return;
      }

      const nextApp = new Elysia()
        .get('/health', (): { ok: boolean; service: "main"; } => ({
          ok: true,
          service: runtimeConfig.main.name,
        }))
        .ws(runtimeConfig.main.websocketPath, {
          body: t.Object({
            type: t.String(),
            // TODO: revisit it's type later
            command: t.Optional(t.String()),
            action: t.Optional(t.String()),
            payload: t.Optional(t.Any()),
          }),
          open(ws): void {
            sockets.add(ws as LiveSocket);
            ws.send(engine.currentState());
            logger.info(`Control websocket client connected: ${sockets.size}`);
          },
          message(ws, message: ControlCommand): void {
            if (message.type === 'chat.command') {
              const command = message.command.trim();
              const id = scheduler.urgent.prependMessageToHead(command);
              logger.info('Manual chat command queued', { id, command });

              ws.send({
                type: 'bot.log',
                level: 'info',
                message: `Queued manual command: ${command}`,
              });

              return;
            }

            const events = engine.applyCommand(message);

            events.forEach((event): void => broadcast(event));
            ws.send(engine.currentState());
          },
          close(ws): void {
            sockets.delete(ws as LiveSocket);
            logger.info('Control websocket client disconnected', { clients: sockets.size });
          },
        });

      nextApp.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
      app = nextApp;

      tickTimer = setInterval((): void => {
        const event = engine.tick();

        if (event) {
          broadcast(event);
        }
      }, runtimeConfig.main.tickIntervalMs);

      const address = runtimeConfig.host + ':' + runtimeConfig.main.port;
      logger.info(`Main control service listening at ${address}`);
    },
    async stop(): Promise<void> {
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
