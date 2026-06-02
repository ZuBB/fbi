import { Elysia, t } from 'elysia';
import type { Kysely } from 'kysely';
import type { Redis } from 'ioredis';
import type { Worker } from 'bullmq';

import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import type { ChatIngressPayload } from '../../shared/protocol/chat.js';
import {
  createChatAnalysisQueue,
  createChatAnalysisWorker,
  createChatIngressWorker,
  createChatIngressQueue,
} from '../../infra/queue/chat-queues.js';
import type { DatabaseSchema } from '../../infra/db/schema.js';
import { ChatRepository } from './chat-repository.js';
import { analyzeChatMessage } from './chat-analysis.js';

type MessageProcessorServiceOptions = {
  db: Kysely<DatabaseSchema>;
  redis: Redis;
};

const logger = createLogger(runtimeConfig.messageProcessor.name);

export function createMessageProcessorService({
  db,
  redis,
}: MessageProcessorServiceOptions) {
  const chatRepository = new ChatRepository(db);
  const ingressQueue = createChatIngressQueue(redis);
  const analysisQueue = createChatAnalysisQueue(redis);

  const ingestionWorker = createChatIngressWorker(redis, async (job) => {
    const now = new Date().toISOString();
    const chatMessageId = await chatRepository.insertChatMessage({
      occured_at: job.data.payload.occuredAt,
      node_html: job.data.payload.nodeHTML,
      received_at: job.data.receivedAt,
      parse_status: 'pending',
      parsed_author: null,
      parsed_text: null,
      analysis_summary: null,
      analysis_payload: null,
      created_at: now,
      updated_at: now,
    });

    await analysisQueue.add('analyze-chat-message', { chatMessageId });

    return { chatMessageId };
  });

  const analysisWorker = createChatAnalysisWorker(redis, async (job) => {
    const row = await chatRepository.findChatMessageById(job.data.chatMessageId);

    if (!row) {
      throw new Error(`Chat message ${job.data.chatMessageId} not found`);
    }

    const analysis = analyzeChatMessage(row);

    await chatRepository.updateChatMessage(row.id, {
      parse_status: 'processed',
      parsed_author: analysis.parsedAuthor,
      parsed_text: analysis.parsedText,
      analysis_summary: analysis.analysisSummary,
      analysis_payload: analysis.analysisPayload,
    });

    return { chatMessageId: row.id };
  });

  const app = new Elysia()
    .get('/health', () => ({
      ok: true,
      service: runtimeConfig.messageProcessor.name,
    }))
    .ws(runtimeConfig.messageProcessor.websocketPath, {
      body: t.Object({
        occuredAt: t.String(),
        nodeHTML: t.String(),
      }),
      open() {
        logger.info('Chat websocket client connected');
      },
      async message(ws, message: ChatIngressPayload) {
        const payload = {
          payload: message,
          receivedAt: new Date().toISOString(),
        };

        await ingressQueue.add('ingest-chat-message', payload);

        ws.send({
          type: 'ack',
          queuedAt: payload.receivedAt,
        });
      },
      close() {
        logger.info('Chat websocket client disconnected');
      },
    });

  const closeWorker = async (worker: Worker) => {
    await worker.close();
  };

  return {
    app,
    workers: [persistenceWorker, analysisWorker],
    async start() {
      const server = app.listen({
        hostname: runtimeConfig.host,
        port: runtimeConfig.messageProcessor.port,
      });

      logger.info('Chat message processor listening', {
        host: runtimeConfig.host,
        port: runtimeConfig.messageProcessor.port,
      });

      return server;
    },
    async stop() {
      await Promise.all([
        closeWorker(ingestionWorker),
        closeWorker(analysisWorker),
        ingressQueue.close(),
        analysisQueue.close(),
      ]);
    },
  };
}
