const COOK_COMMAND_PREFIX = '— !зварити ';
const COOK_COMMAND_SUFFIX = /— !зварити [^\n]+$/u;

export const endsWithCookCommand = (message: string): boolean => {
  const command = message.match(COOK_COMMAND_SUFFIX)?.[0];

  return (
    command !== undefined &&
    command.length > COOK_COMMAND_PREFIX.length &&
    message.endsWith(command)
  );
};
