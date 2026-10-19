const LOGIN_PREFIX_PATTERN = /^[@#]/u;

export const normalizeLogin = (value: string): string =>
  value.trim().replace(LOGIN_PREFIX_PATTERN, '').toLowerCase();
