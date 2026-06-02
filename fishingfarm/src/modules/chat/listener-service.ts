import { Elysia, t } from 'elysia';

import { createChatIngressQueue } from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import type {
  ChatEventEnvelope,
  ChatIngressPayload,
} from '../../shared/protocol/chat.js';

const CHAT_PIPELINE_VERSION = 1;

type ListenerService = ReturnType<typeof createListenerService>;

const logger = createLogger(runtimeConfig.listener.name);
const getErrorMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

const createEnvelope = (
  payload: ChatIngressPayload,
  receivedAt: string,
): ChatEventEnvelope => ({
  messageId: payload.messageId,
  source: 'addon',
  originalEvent: {
    occuredAt: payload.occuredAt,
    author: payload.author,
    message: payload.message,
    addressee: payload.addressee,
    messageType: payload.messageType,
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

  const app = new Elysia()
    .onError(({ code, error, path }) => {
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
        message: t.String(),
        addressee: t.Nullable(t.String()),
        messageType: t.Nullable(t.String()),
        nodeHTML: t.String(),
      }),
      open() {
        logger.info('Chat listener client connected');
      },
      async message(_ws, message: ChatIngressPayload) {
        const receivedAt = new Date().toISOString();
        const event = createEnvelope(message, receivedAt);

        await validateQueue.add('validate-chat-message', { event });

        logger.info('Queued chat message for validation', {
          messageId: event.messageId,
          source: event.source,
          occuredAt: event.originalEvent.occuredAt,
        });
      },
      close(_ws, code, reason) {
        logger.info('Chat listener client disconnected', { code, reason });
      },
    });

  return {
    async start() {
      const server = app.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.listener.port,
      });

      logger.info('Listener service listening', {
        host: runtimeConfig.host,
        port: runtimeConfig.listener.port,
      });

      return server;
    },
    async stop() {
      await validateQueue.close();
    },
  };
}

export type ListenerServiceHandle = ListenerService;
