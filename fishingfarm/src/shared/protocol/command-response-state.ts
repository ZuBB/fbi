export type CommandResponseState = {
  commandId: string;
  lastResponseAt: string;
};

export const getCommandResponseStateObjectType = (commandId: string): string =>
  `command-response:${commandId}`;

const isRecord = (value: unknown): value is Record<string, unknown> => {
  return typeof value === 'object' && value !== null;
};

export const isCommandResponseState = (value: unknown): value is CommandResponseState => {
  if (!isRecord(value)) {
    return false;
  }

  return typeof value.commandId === 'string' && typeof value.lastResponseAt === 'string';
};
