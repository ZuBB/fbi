import { createCommunicatorOutgoingQueue } from '../../infra/queue/chat-queues.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import {
  ChatRepository,
  OutgoingMessagesRepository,
} from '../../infra/db/index.js';
import type { ChatMessageRow } from '../../infra/db/schema.js';
import { commands, OthersCommands } from '../../shared/protocol/commands/others.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';

const pollInterval = runtimeConfig.decider.pollIntervalMs;
const HOURLY_COMMAND_MINUTE = 0;
const HOURLY_COMMAND_SECOND = 20;

const decideOutgoingMessage = (_row: ChatMessageRow): string | null => {
  return null;
};

export function createDeciderService({ db, logger }: ServiceDependencies) {
  const chatRepository = new ChatRepository(db);
  const outgoingMessagesRepository = new OutgoingMessagesRepository(db);
  const outgoingQueue = createCommunicatorOutgoingQueue();
  let lastSeenId = 0;
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let commandTimer: ReturnType<typeof setInterval> | null = null;
  let polling = false;
  let lastWeatherCommandHour: string | null = null;

  const enqueueOutgoingMessage = async (message: string) => {
    const outgoingMessageId = await outgoingMessagesRepository.createOutgoingMessage({
      channel: runtimeConfig.communicator.channelUsername,
      message,
    });

    await outgoingQueue.add('send-outgoing-message', { outgoingMessageId });
  };

  const issueHourlyCommands = async () => {
    const now = new Date();

    if (now.getMinutes() !== HOURLY_COMMAND_MINUTE) {
      return;
    }

    if (now.getSeconds() < HOURLY_COMMAND_SECOND) {
      return;
    }

    const hourKey = now.toISOString().slice(0, 13);

    if (hourKey === lastWeatherCommandHour) {
      return;
    }

    await enqueueOutgoingMessage(commands[OthersCommands.WEATHER].text);
    lastWeatherCommandHour = hourKey;

    logger.info('Issued hourly command', {
      command: commands[OthersCommands.WEATHER].text,
      hour: hourKey,
    });
  };

  return {
    async start() {
      await issueHourlyCommands();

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

          for (const row of rows) {
            const message = decideOutgoingMessage(row);

            if (!message) {
              continue;
            }

            await enqueueOutgoingMessage(message);
          }
        } finally {
          polling = false;
        }
      }, runtimeConfig.decider.pollIntervalMs);

      commandTimer = setInterval(() => {
        void issueHourlyCommands().catch((error) => {
          logger.error('Failed to issue hourly commands', error);
        });
      }, pollInterval);

      logger.info('Decider service started. Poll interval: %s ms', pollInterval);
    },
    async stop() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }

      if (commandTimer) {
        clearInterval(commandTimer);
        commandTimer = null;
      }

      await outgoingQueue.close();
    },
  };
}
