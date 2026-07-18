import { Elysia, t } from 'elysia';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ControlCommand, ControlEvent } from '../../shared/protocol/control.js';
import type { LoggerInstance } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { ControlEngine } from './control-engine.js';

type LiveSocket = { send(message: ControlEvent): void };
type ControlServiceOptions = { logger: LoggerInstance; scheduler: MessageScheduler };
type ControlAppHandle = {
  listen(options: { hostname: string; port: number }): unknown;
  stop(): Promise<unknown>;
};

const createBroadcaster = (sockets: Set<LiveSocket>) => {
  return (event: ControlEvent): void => sockets.forEach((socket): void => socket.send(event));
};

export const createControlMessageHandler = (options: {
  broadcast(event: ControlEvent): void;
  engine: ControlEngine;
  logger: LoggerInstance;
  scheduler: MessageScheduler;
}) => (socket: LiveSocket, message: ControlCommand): void => {
  if (message.type === 'chat.command') {
    const command = message.command?.trim();
    if (!command) {
      socket.send({ type: 'bot.log', level: 'warn', message: 'Ignored empty manual command' });
      return;
    }
    const id = options.scheduler.urgent.prependMessageToHead(command);
    options.logger.info({ event: 'control.command_queued', messageId: id },
      'Manual chat command queued');
    socket.send({ type: 'bot.log', level: 'info', message: `Queued manual command: ${command}` });
    return;
  }
  for (const event of options.engine.applyCommand(message)) options.broadcast(event);
  socket.send(options.engine.currentState());
};

const createControlApp = (options: {
  broadcast(event: ControlEvent): void;
  engine: ControlEngine;
  logger: LoggerInstance;
  scheduler: MessageScheduler;
  sockets: Set<LiveSocket>;
}): ControlAppHandle => {
  const handleMessage = createControlMessageHandler(options);
  return new Elysia()
    .get('/health', (): { ok: boolean; service: string } => ({
      ok: true, service: runtimeConfig.main.name,
    }))
    .ws(runtimeConfig.main.websocketPath, {
      body: t.Object({
        type: t.String(), command: t.Optional(t.String()),
        action: t.Optional(t.String()), payload: t.Optional(t.Any()),
      }),
      open(ws): void {
        options.sockets.add(ws as LiveSocket);
        ws.send(options.engine.currentState());
        options.logger.info({ event: 'control.client_connected', clients: options.sockets.size },
          'Control websocket client connected');
      },
      message(ws, message: ControlCommand): void {
        handleMessage(ws as LiveSocket, message);
      },
      close(ws): void {
        options.sockets.delete(ws as LiveSocket);
        options.logger.info({ event: 'control.client_disconnected', clients: options.sockets.size },
          'Control websocket client disconnected');
      },
    });
};

export function createControlService({ logger, scheduler }: ControlServiceOptions): ServiceLifecycle {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();
  const broadcast = createBroadcaster(sockets);
  let app: ControlAppHandle | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  return {
    async start(): Promise<void> {
      if (app) return;
      const nextApp = createControlApp({ broadcast, engine, logger, scheduler, sockets });
      nextApp.listen({ hostname: runtimeConfig.host, port: runtimeConfig.main.port });
      app = nextApp;
      tickTimer = setInterval((): void => {
        const event = engine.tick();
        if (event) broadcast(event);
      }, runtimeConfig.main.tickIntervalMs);
      logger.info({ event: 'control.listening', host: runtimeConfig.host, port: runtimeConfig.main.port },
        'Main control service listening');
    },
    async stop(): Promise<void> {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      sockets.clear();
      if (app) await app.stop();
      app = null;
    },
  };
}
