import { AuthCredentialsRepository } from '../../infra/db/index.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import { TwitchTokenService } from './twitch-token-service.js';

export function createTokenManagerService({ db, logger }: ServiceDependencies) {
  const repository = new AuthCredentialsRepository(db);
  const tokenService = new TwitchTokenService({ repository, logger });
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let refreshing = false;

  const refresh = async () => {
    if (refreshing) {
      return;
    }

    refreshing = true;

    try {
      await tokenService.safeEnsureFreshCredential();
    } finally {
      refreshing = false;
    }
  };

  return {
    async start() {
      await refresh();
      const pollIntervalMs = runtimeConfig.tokenManager.pollIntervalMs;

      pollTimer = setInterval(() => {
        void refresh().catch((error) => {
          logger.error('Scheduled Twitch credential refresh failed', error);
        });
      }, pollIntervalMs);

      logger.info(`Token manager service started, polling every ${pollIntervalMs}ms`);
    },
    async stop() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    },
  };
}
