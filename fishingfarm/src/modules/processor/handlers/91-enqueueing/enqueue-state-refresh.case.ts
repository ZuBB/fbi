import { runtimeConfig } from '../../../../shared/config/runtime.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { CommandDefinition } from '../../../../shared/protocol/commands/command-definition.js';
import {
  commands as fishingCommands,
  FishingCommands,
} from '../../../../shared/protocol/commands/fishing.js';
import {
  commands as profileCommands,
  ProfileCommands,
} from '../../../../shared/protocol/commands/profile.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageScheduler } from '../../../scheduler/index.js';
import type { MessageHandler } from '../_handler.interface.js';

const ENQUEUE_STATE_REFRESH_VALUE = 'enqueue-state-refresh';

const REFRESH_DEBOUNCE_MS = 2_000;

function getRefreshCommands(
  messageType: BotsMessageType | null,
): CommandDefinition[] {
  switch (messageType) {
    case BotsMessageType.BOAT_IMPROVED:
      return [fishingCommands[FishingCommands.BOAT_DETAILS]];
    case BotsMessageType.REPOSITION:
      return [profileCommands[ProfileCommands.BUFFS_ALL]];
    case BotsMessageType.PRESTIGE_BUMP:
      return [
        fishingCommands[FishingCommands.BOAT_DETAILS],
        profileCommands[ProfileCommands.BUFFS_ALL],
      ];
    default:
      return [];
  }
}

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
      if (!isConfiguredPlayer) return data;
      const commands = getRefreshCommands(messageType);
      if (commands.length === 0) return data;

      const now = Date.now();
      if (now - lastQueuedAt < REFRESH_DEBOUNCE_MS) return data;
      lastQueuedAt = now;

      for (const command of commands) {
        scheduler.urgent.appendMessage(command.text);
        logger?.info(`Queued state refresh: ${command.id}`);
      }

      return data;
    },
  };
};
