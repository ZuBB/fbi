import { elysiaLogger } from '@logtape/elysia';
import { Elysia, t } from 'elysia';

import { runtimeConfig } from '../../shared/config/runtime.js';
import type {
  ControlCommand,
  ControlEvent,
} from '../../shared/protocol/control.js';
import {
  getElysiaLoggerCategory,
  type Logger,
} from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import type { PlayerControl } from '../dispatcher/player-control.js';
import type { MessageScheduler } from '../scheduler/index.js';
import { ControlEngine } from './control-engine.js';
import {
  createDrillsSnapshotEvent,
  handleDrillsCommand,
} from './drills-control.js';

type LiveSocket = { send(message: ControlEvent): void };
type ControlServiceOptions = {
  // Present in dispatcher mode; drill controls and manual commands go through it.
  drills?: PlayerControl;
  logger: Logger;
  scheduler: MessageScheduler;
};
type ControlAppHandle = {
  listen(options: { hostname: string; port: number }): unknown;
  stop(): Promise<unknown>;
};

const CHAT_COMMAND_VALUE = 'chat.command';
const BOT_LOG_VALUE = 'bot.log';
const WARN_VALUE = 'warn';
const IGNORED_EMPTY_MANUAL_COMMAND_VALUE = 'Ignored empty manual command';
const INFO_VALUE = 'info';
const HEALTH_VALUE = '/health';
const SCHEDULER_NEXT_COMMAND_VALUE = 'scheduler.next-command';

export const createNextCommandEvent = (
  scheduler: MessageScheduler,
): Extract<ControlEvent, { type: typeof SCHEDULER_NEXT_COMMAND_VALUE }> => {
  const inspection = scheduler.inspect();
  const candidate = inspection.nextCandidate;
  if (!candidate) {
    return { type: SCHEDULER_NEXT_COMMAND_VALUE, command: null, sendAt: null };
  }

  const sendAt = Math.max(
    inspection.inspectedAt.getTime(),
    inspection.throttle.nextAttemptAt.getTime(),
    candidate.eligibleAt?.getTime() ?? 0,
    candidate.scheduledAt?.getTime() ?? 0,
  );
  return {
    type: SCHEDULER_NEXT_COMMAND_VALUE,
    command: candidate.message,
    sendAt: new Date(sendAt).toISOString(),
  };
};

const createBroadcaster = (sockets: Set<LiveSocket>) => {
  return (event: ControlEvent): void =>
    sockets.forEach((socket): void => socket.send(event));
};

export const createControlMessageHandler =
  (options: {
    broadcast(event: ControlEvent): void;
    drills?: PlayerControl;
    engine: ControlEngine;
    logger: Logger;
    scheduler: MessageScheduler;
  }) =>
  (socket: LiveSocket, message: ControlCommand): void => {
    if (
      options.drills &&
      handleDrillsCommand(options.drills, socket, message, (event): void =>
        options.broadcast(event),
      )
    ) {
      return;
    }
    if (message.type === CHAT_COMMAND_VALUE) {
      const command = message.command?.trim();
      if (!command) {
        socket.send({
          type: BOT_LOG_VALUE,
          level: WARN_VALUE,
          message: IGNORED_EMPTY_MANUAL_COMMAND_VALUE,
        });
        return;
      }
      const id = options.scheduler.urgent.prependMessageToHead(command);
      options.logger.info(`Manual chat command queued: ${id}`);
      socket.send({
        type: BOT_LOG_VALUE,
        level: INFO_VALUE,
        message: `Queued manual command: ${command}`,
      });
      return;
    }
    for (const event of options.engine.applyCommand(message))
      options.broadcast(event);
    socket.send(options.engine.currentState());
  };

const createControlApp = (options: {
  broadcast(event: ControlEvent): void;
  drills?: PlayerControl;
  engine: ControlEngine;
  logger: Logger;
  scheduler: MessageScheduler;
  sockets: Set<LiveSocket>;
}): ControlAppHandle => {
  const handleMessage = createControlMessageHandler(options);
  return new Elysia()
    .use(
      elysiaLogger({
        category: getElysiaLoggerCategory(),
        context: false,
      }),
    )
    .get(HEALTH_VALUE, (): { ok: boolean; service: string } => ({
      ok: true,
      service: runtimeConfig.main.name,
    }))
    .ws(runtimeConfig.main.websocketPath, {
      body: t.Object({
        type: t.String(),
        command: t.Optional(t.String()),
        action: t.Optional(t.String()),
        payload: t.Optional(t.Any()),
        requestId: t.Optional(t.String()),
        drillId: t.Optional(t.String()),
        playerId: t.Optional(t.String()),
      }),
      open(ws): void {
        options.sockets.add(ws as LiveSocket);
        ws.send(options.engine.currentState());
        ws.send(createNextCommandEvent(options.scheduler));
        if (options.drills) ws.send(createDrillsSnapshotEvent(options.drills));
        options.logger.info(
          `Control websocket client connected; clients: ${options.sockets.size}`,
        );
      },
      message(ws, message: ControlCommand): void {
        handleMessage(ws as LiveSocket, message);
      },
      close(ws): void {
        options.sockets.delete(ws as LiveSocket);
        options.logger.info(
          `Control websocket client disconnected; clients: ${options.sockets.size}`,
        );
      },
    });
};

export function createControlService({
  drills,
  logger,
  scheduler,
}: ControlServiceOptions): ServiceLifecycle {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();
  const broadcast = createBroadcaster(sockets);
  let app: ControlAppHandle | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeScheduler: (() => boolean) | null = null;
  return {
    async start(): Promise<void> {
      if (app) return;
      const nextApp = createControlApp({
        broadcast,
        drills,
        engine,
        logger,
        scheduler,
        sockets,
      });
      nextApp.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
      app = nextApp;
      unsubscribeScheduler = scheduler.onChange((): void => {
        broadcast(createNextCommandEvent(scheduler));
      });
      let lastDrillsSnapshot = '';
      tickTimer = setInterval((): void => {
        const event = engine.tick();
        if (event) broadcast(event);
        broadcast(createNextCommandEvent(scheduler));
        if (!drills || sockets.size === 0) return;
        const snapshot = createDrillsSnapshotEvent(drills);
        const serialized = JSON.stringify(snapshot);
        if (serialized === lastDrillsSnapshot) return;
        lastDrillsSnapshot = serialized;
        broadcast(snapshot);
      }, runtimeConfig.main.tickIntervalMs);
      logger.info('Main control service listening', {
        host: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
    },
    async stop(): Promise<void> {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      unsubscribeScheduler?.();
      unsubscribeScheduler = null;
      sockets.clear();
      if (app) await app.stop();
      app = null;
    },
  };
}
