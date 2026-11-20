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
import type { OverlayLink } from './overlay-link.js';

type LiveSocket = { send(message: ControlEvent): void };
type ControlServiceOptions = {
  // Drill controls and manual commands go through it.
  drills: PlayerControl;
  logger: Logger;
  // Bot services that ask the overlays for something go through it.
  overlay?: OverlayLink;
  scheduler: MessageScheduler;
};
type ControlAppHandle = {
  listen(options: { hostname: string; port: number }): unknown;
  stop(): Promise<unknown>;
};

const HEALTH_VALUE = '/health';
const SCHEDULER_NEXT_COMMAND_VALUE = 'scheduler.next-command';
const SCREENSHOT_RESULT_VALUE = 'screenshot.result';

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
    drills: PlayerControl;
    engine: ControlEngine;
    overlay?: OverlayLink;
  }) =>
  (socket: LiveSocket, message: ControlCommand): void => {
    // An answer to a bot service's request; nothing to echo back.
    if (message.type === SCREENSHOT_RESULT_VALUE) {
      options.overlay?.receiveScreenshot(message);
      return;
    }
    if (
      handleDrillsCommand(options.drills, socket, message, (event): void =>
        options.broadcast(event),
      )
    ) {
      return;
    }
    for (const event of options.engine.applyCommand(message))
      options.broadcast(event);
    socket.send(options.engine.currentState());
  };

const createControlApp = (options: {
  broadcast(event: ControlEvent): void;
  drills: PlayerControl;
  engine: ControlEngine;
  logger: Logger;
  overlay?: OverlayLink;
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
        // screenshot.result
        ok: t.Optional(t.Boolean()),
        image: t.Optional(t.String()),
        error: t.Optional(t.String()),
        details: t.Optional(t.Record(t.String(), t.Unknown())),
      }),
      open(ws): void {
        options.sockets.add(ws as LiveSocket);
        ws.send(options.engine.currentState());
        ws.send(createNextCommandEvent(options.scheduler));
        ws.send(createDrillsSnapshotEvent(options.drills));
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
  overlay,
  scheduler,
}: ControlServiceOptions): ServiceLifecycle {
  const engine = new ControlEngine();
  const sockets = new Set<LiveSocket>();
  const broadcast = createBroadcaster(sockets);
  let app: ControlAppHandle | null = null;
  let tickTimer: ReturnType<typeof setInterval> | null = null;
  let unsubscribeScheduler: (() => boolean) | null = null;
  let detachOverlay: (() => void) | null = null;
  return {
    async start(): Promise<void> {
      if (app) return;
      const nextApp = createControlApp({
        broadcast,
        drills,
        engine,
        logger,
        overlay,
        scheduler,
        sockets,
      });
      nextApp.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.main.port,
      });
      app = nextApp;
      detachOverlay =
        overlay?.attach((event): number => {
          broadcast(event);
          return sockets.size;
        }) ?? null;
      unsubscribeScheduler = scheduler.onChange((): void => {
        broadcast(createNextCommandEvent(scheduler));
      });
      let lastDrillsSnapshot = '';
      tickTimer = setInterval((): void => {
        const event = engine.tick();
        if (event) broadcast(event);
        broadcast(createNextCommandEvent(scheduler));
        if (sockets.size === 0) return;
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
      detachOverlay?.();
      detachOverlay = null;
      sockets.clear();
      if (app) await app.stop();
      app = null;
    },
  };
}
