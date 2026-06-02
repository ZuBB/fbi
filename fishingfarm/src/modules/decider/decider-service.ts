import type { Database } from 'bun:sqlite';

import { runtimeConfig } from '../../shared/config/runtime.js';
import { createLogger } from '../../shared/logging/logger.js';
import { ChatRepository } from '../../shared/chat/chat-repository.js';

type DeciderServiceOptions = {
  db: Database;
};

const logger = createLogger(runtimeConfig.decider.name);

export function createDeciderService({ db }: DeciderServiceOptions) {
  const chatRepository = new ChatRepository(db);
  let lastSeenId = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let polling = false;

  return {
    async start() {
      pollTimer = setInterval(async () => {
        if (polling) {
          return;
        }

        polling = true;

        try {
          const rows = await chatRepository.findChatMessagesAfterId(lastSeenId);

          if (rows.length === 0) {
            return;
          }

          lastSeenId = rows[rows.length - 1]?.id ?? lastSeenId;

          // logger.info('Decider scanned persisted chat messages', {
          //   count: rows.length,
          //   lastSeenId,
          // });
        } finally {
          polling = false;
        }
      }, runtimeConfig.decider.pollIntervalMs);

      logger.info('Decider service started', {
        pollIntervalMs: runtimeConfig.decider.pollIntervalMs,
      });
    },
    async stop() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    },
  };
}
