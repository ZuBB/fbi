export type CliArguments = {
  positional: string[];
  flags: Map<string, string | true>;
};

const FLAG_PREFIX = '--';
const NAME_AND_VALUE = 2;

// `--name value` and `--name=value` set a value. Boolean flags, and a flag
// followed by another flag or nothing, are `true`.
export const parseCliArguments = (
  argv: readonly string[],
  booleanFlags: ReadonlySet<string> = new Set(),
): CliArguments => {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith(FLAG_PREFIX)) {
      positional.push(argument);
      continue;
    }
    const [name, inline] = argument
      .slice(FLAG_PREFIX.length)
      .split('=', NAME_AND_VALUE);
    const next = argv[index + 1];
    if (inline !== undefined) {
      flags.set(name, inline);
    } else if (booleanFlags.has(name)) {
      flags.set(name, true);
    } else if (next !== undefined && !next.startsWith(FLAG_PREFIX)) {
      flags.set(name, next);
      index += 1;
    } else {
      flags.set(name, true);
    }
  }
  return { positional, flags };
};

export const readFlagValue = (
  args: CliArguments,
  name: string,
): string | undefined => {
  const value = args.flags.get(name);
  return typeof value === 'string' ? value : undefined;
};
