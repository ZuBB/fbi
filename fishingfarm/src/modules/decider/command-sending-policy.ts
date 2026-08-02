import { runtimeConfig } from '../../shared/index.js';
import type { CommandDefinition } from '../../shared/protocol/commands/command-definition.js';

export const withCommandSendingPolicy = <T extends CommandDefinition>(
  command: T,
): T & { skipCommandSending: boolean } => ({
  ...command,
  skipCommandSending:
    command.skipCommandSending === true ||
    runtimeConfig.commands.skipCommandSendingCommandIds.has(command.id),
});
