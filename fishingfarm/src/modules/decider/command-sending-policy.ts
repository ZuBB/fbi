import { runtimeConfig } from '../../shared/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';

export const withCommandSendingPolicy = <T extends CommandDefinition>(command: T) => ({
  ...command,
  skipCommandSending:
    command.skipCommandSending === true ||
    runtimeConfig.commands.skipCommandSendingCommandIds.has(command.id),
});
