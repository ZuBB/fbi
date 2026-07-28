import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import { commands as profileCommands, ProfileCommands } from '../../../../shared/protocol/commands/profile.js';
import { commands as fishingCommands, FishingCommands } from '../../../../shared/protocol/commands/fishing.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';

const ENQUEUE_STATE_REFRESH_VALUE = 'enqueue-state-refresh';


const REFRESH_DEBOUNCE_MS = 2_000;

export const createEnqueueStateRefreshHandler = ({
  scheduler,
  logger,
}: {
  scheduler: MessageScheduler;
  logger?: Logger;
}): MessageHandler => {
  let lastQueuedAt = 0;
  const configuredPlayer = runtimeConfig.chatter.senderUsername.toLowerCase();

  return {
    name: ENQUEUE_STATE_REFRESH_VALUE,
    handle(data) {
      const { addressee, messageType } = data.transformedEvent;
      const isConfiguredPlayer =
        addressee?.replace(/^@/u, '').toLowerCase() === configuredPlayer;
      const command = messageType === BotsMessageType.BOAT_IMPROVED && isConfiguredPlayer
        ? fishingCommands[FishingCommands.BOAT_DETAILS]
        : messageType === BotsMessageType.REPOSITION && isConfiguredPlayer
          ? profileCommands[ProfileCommands.BUFFS_ALL]
          : null;

      if (!command) return data;
      const now = Date.now();
      if (now - lastQueuedAt < REFRESH_DEBOUNCE_MS) return data;
      lastQueuedAt = now;
      scheduler.urgent.appendMessage(command.text);
      logger?.info('Queued state refresh', { event: 'state.refresh_queued', commandId: command.id });
      return data;
    },
  };
};
