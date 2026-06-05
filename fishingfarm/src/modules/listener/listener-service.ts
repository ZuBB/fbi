import { Elysia, t } from 'elysia';

import { createChatIngressQueue } from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import type {
  MessageEventEnvelope,
  MessageIngressPayload,
} from '../../shared/protocol/chat.js';

const CHAT_PIPELINE_VERSION = 1;
const STATS_LOG_INTERVAL_MS = 5 * 60 * 1000;

type ListenerService = ReturnType<typeof createListenerService>;

const logger = createLogger(runtimeConfig.listener.name);
const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const createEnvelope = (
  payload: MessageIngressPayload,
  receivedAt: string,
): MessageEventEnvelope => ({
  messageId: payload.messageId,
  source: 'addon',
  originalEvent: {
    occuredAt: payload.occuredAt,
    author: payload.author,
    addressee: payload.addressee,
    messageType: payload.messageType,
    messageTypeFallback: payload.messageTypeFallback,
    messageTypeReason: payload.messageTypeReason,
    message: payload.message,
    fullMessage: payload.fullMessage,
    nodeHTML: payload.nodeHTML,
  },
  transformedEvent: {},
  serviceFields: {
    pipelineVersion: CHAT_PIPELINE_VERSION,
    parseWarnings: [],
    receivedAt,
  },
});

export function createListenerService() {
  const validateQueue = createChatIngressQueue();
  const stats = {
    received: 0,
    queued: 0,
    discarded: 0,
  };
  let statsTimer: ReturnType<typeof setInterval> | null = null;

  const logAndResetStats = () => {
    const { received, queued, discarded } = stats;
    const types = [`received: ${received}`, `queued: ${queued}`, `discarded: ${discarded}`];

    logger.info('5 mins stats: ', types.join(', '));

    stats.received = 0;
    stats.queued = 0;
    stats.discarded = 0;
  };

  const app = new Elysia()
    .onError(({ code, error, path }) => {
      if (path === runtimeConfig.listener.websocketPath) {
        stats.discarded += 1;
      }

      logger.error('Listener request failed', {
        code,
        path,
        message: getErrorMessage(error),
        detail:
          code === 'VALIDATION' && typeof (error as { detail?: unknown }).detail === 'function'
            ? (error as { detail: (message: unknown) => unknown }).detail(
                getErrorMessage(error),
              )
            : undefined,
      });
    })
    .get('/health', () => ({
      ok: true,
      service: runtimeConfig.listener.name,
    }))
    .ws(runtimeConfig.listener.websocketPath, {
      body: t.Object({
        messageId: t.String(),
        occuredAt: t.String(),
        author: t.String(),
        messageType: t.Nullable(t.String()),
        messageTypeFallback: t.Nullable(t.String()),
        messageTypeReason: t.Nullable(t.String()),
        message: t.String(),
        fullMessage: t.Nullable(t.String()),
        addressee: t.Nullable(t.String()),
        nodeHTML: t.String(),
      }),
      open() {
        logger.info('Chat listener client connected');
      },
      async message(_ws, message: MessageIngressPayload) {
        stats.received += 1;
        const receivedAt = new Date().toISOString();
        const event = createEnvelope(message, receivedAt);

        await validateQueue.add('validate-chat-message', { event });
        stats.queued += 1;
      },
      close(_ws, code, reason) {
        logger.info('Chat listener client disconnected', { code, reason });
      },
    });

  return {
    async start() {
      const hostname = runtimeConfig.host;
      const port = runtimeConfig.listener.port;
      const server = app.listen({ hostname, port });

      statsTimer = setInterval(logAndResetStats, STATS_LOG_INTERVAL_MS);

      logger.info(`Listener service listening at ${hostname}:${port}`);

      return server;
    },
    async stop() {
      if (statsTimer) {
        clearInterval(statsTimer);
        statsTimer = null;
      }

      await validateQueue.close();
    },
  };
}

export type ListenerServiceHandle = ListenerService;
