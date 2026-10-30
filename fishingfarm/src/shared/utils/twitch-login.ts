const LOGIN_PREFIX_PATTERN = /^[@#]/u;
const PLAYER_ID_PREFIX = '@';

export const normalizeLogin = (value: string): string =>
  value.trim().replace(LOGIN_PREFIX_PATTERN, '').toLowerCase();

// Player IDs are the lowercase `@login`, the form game messages address.
export const toPlayerId = (login: string): string =>
  `${PLAYER_ID_PREFIX}${normalizeLogin(login)}`;
