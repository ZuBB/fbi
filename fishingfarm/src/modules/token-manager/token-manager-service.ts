import { runtimeConfig } from '../../shared/config/runtime.js';
import type { Logger } from '../../shared/services/logger.js';
import type { ServiceLifecycle } from '../../shared/types/service-lifecycle.js';
import {
  isReauthRequired,
  TwitchTokenRequestError,
} from './twitch-token-errors.js';
import type { TwitchTokenService } from './twitch-token-service.js';

type TokenManagerOptions = {
  logger: Logger;
  tokens: TwitchTokenService;
};

const VALIDATE_INTERVAL_MS = 3_600_000;

// Runs a credential check and reports a re-auth state once, until a check
// succeeds again. Token request failures were already logged with their backoff.
const createCheckRunner = (
  logger: Logger,
): ((check: () => Promise<unknown>) => Promise<void>) => {
  let reportedReauth = false;
  const report = (error: unknown): void => {
    if (isReauthRequired(error)) {
      if (!reportedReauth) {
        logger.error(
          `${error instanceof Error ? error.message : String(error)}; chat stays disconnected until the account is re-authorized`,
        );
      }
      reportedReauth = true;
      return;
    }
    if (!(error instanceof TwitchTokenRequestError)) {
      logger.error('Twitch credential check failed', { error });
    }
  };
  return async (check): Promise<void> => {
    try {
      await check();
      reportedReauth = false;
    } catch (error) {
      report(error);
    }
  };
};

// Keeps one account's token fresh and validated. It never fails the runtime.
export function createTokenManagerService({
  logger,
  tokens,
}: TokenManagerOptions): ServiceLifecycle {
  let refreshTimer: ReturnType<typeof setInterval> | null = null;
  let validateTimer: ReturnType<typeof setInterval> | null = null;
  const run = createCheckRunner(logger);
  const refresh = (): Promise<void> =>
    run((): Promise<unknown> => tokens.ensureFreshCredential());
  const validate = (): Promise<void> =>
    run((): Promise<void> => tokens.validate());

  return {
    async start(): Promise<void> {
      await refresh();
      await validate();
      const pollIntervalMs = runtimeConfig.tokenManager.pollIntervalMs;
      refreshTimer = setInterval((): void => void refresh(), pollIntervalMs);
      validateTimer = setInterval(
        (): void => void validate(),
        VALIDATE_INTERVAL_MS,
      );
      logger.info(
        `Token manager started for @${tokens.account.login}; poll interval: ${pollIntervalMs}ms`,
      );
    },
    async stop(): Promise<void> {
      if (refreshTimer) clearInterval(refreshTimer);
      if (validateTimer) clearInterval(validateTimer);
      refreshTimer = null;
      validateTimer = null;
    },
  };
}
