import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';

// Twitch OAuth endpoints and protocol values.
export const TWITCH_DEVICE_URL = 'https://id.twitch.tv/oauth2/device';
export const TWITCH_TOKEN_URL = 'https://id.twitch.tv/oauth2/token';
export const TWITCH_VALIDATE_URL = 'https://id.twitch.tv/oauth2/validate';
export const POST_METHOD = 'POST';
export const REFRESH_TOKEN_GRANT_TYPE = 'refresh_token';
export const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
export const SCOPE_SEPARATOR = ' ';
// The chat scopes the bot needs; IRC login and sending both use them.
export const CHAT_SCOPES = ['chat:read', 'chat:edit'] as const;

export const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_TOO_MANY_REQUESTS = 429;
export const HTTP_SERVER_ERROR = 500;

// Twitch's error messages the code reacts to.
export const INVALID_REFRESH_TOKEN_PATTERN = /invalid refresh token/iu;
export const DEVICE_AUTHORIZATION_PENDING = 'authorization_pending';
export const DEVICE_SLOW_DOWN = 'slow_down';
export const DEVICE_SLOW_DOWN_STEP_SECONDS = 5;

// Refresh timing.
export const REQUEST_TIMEOUT_MS = 10_000;
export const FIRST_RETRY_DELAY_MS = 30_000;
export const MAXIMUM_RETRY_DELAY_MINUTES = 15;
export const MAXIMUM_RETRY_DELAY_MS =
  MAXIMUM_RETRY_DELAY_MINUTES * MILLISECONDS_PER_MINUTE;
export const RETRY_BACKOFF_FACTOR = 2;
export const VALIDATE_INTERVAL_MS = 3_600_000;

// Names used in logs and error messages.
export const TOKEN_MANAGER_LOGGER_SCOPE = 'token-manager';
export const REFRESH_ACTION = 'token refresh';
export const VALIDATION_ACTION = 'validation';
export const EMPTY_BODY_VALUE = 'no response body';

export const NEEDS_REAUTH_STATUS = 'needs_reauth';

export const REAUTH_REQUIRED_ERROR_NAME = 'TwitchReauthRequiredError';
export const TOKEN_REQUEST_ERROR_NAME = 'TwitchTokenRequestError';
// The chat library wraps errors; this is how far their causes are searched.
export const MAXIMUM_CAUSE_DEPTH = 5;
