const TEXT_1_VALUE = '1';
const TRUE_VALUE = 'true';
const YES_VALUE = 'yes';
const ON_VALUE = 'on';
const TEXT_0_VALUE = '0';
const FALSE_VALUE = 'false';
const NO_VALUE = 'no';
const OFF_VALUE = 'off';

const appEnvs = ['development', 'production'] as const;

export type AppEnv = (typeof appEnvs)[number];

type NumberOptions = {
  integer?: boolean;
  min?: number;
  max?: number;
};

export function readAppEnv(env = process.env): AppEnv {
  const value = env.APP_ENV?.trim() || 'development';

  if (appEnvs.includes(value as AppEnv)) {
    return value as AppEnv;
  }

  throw new Error(
    `Invalid APP_ENV "${value}". Expected one of: ${appEnvs.join(', ')}`,
  );
}

export function readOptionalString(
  name: string,
  fallback: string,
  env = process.env,
): string {
  const value = env[name]?.trim();

  return value ? value : fallback;
}

export function readOptionalBoolean(
  name: string,
  fallback: boolean,
  env = process.env,
): boolean {
  const rawValue = env[name]?.trim().toLowerCase();

  if (!rawValue) {
    return fallback;
  }

  if ([TEXT_1_VALUE, TRUE_VALUE, YES_VALUE, ON_VALUE].includes(rawValue)) {
    return true;
  }

  if ([TEXT_0_VALUE, FALSE_VALUE, NO_VALUE, OFF_VALUE].includes(rawValue)) {
    return false;
  }

  throw new Error(
    `Invalid ${name} "${env[name]}". Expected one of: true, false, 1, 0, yes, no, on, off.`,
  );
}

export function readOptionalNumber(
  name: string,
  fallback: number,
  options: NumberOptions = {},
  env = process.env,
): number {
  const rawValue = env[name]?.trim();

  if (!rawValue) {
    return fallback;
  }

  const value = Number(rawValue);

  if (!Number.isFinite(value)) {
    throw new Error(`Invalid ${name} "${rawValue}". Expected a number.`);
  }

  if (options.integer && !Number.isInteger(value)) {
    throw new Error(`Invalid ${name} "${rawValue}". Expected an integer.`);
  }

  if (options.min !== undefined && value < options.min) {
    throw new Error(
      `Invalid ${name} "${rawValue}". Expected at least ${options.min}.`,
    );
  }

  if (options.max !== undefined && value > options.max) {
    throw new Error(
      `Invalid ${name} "${rawValue}". Expected at most ${options.max}.`,
    );
  }

  return value;
}
