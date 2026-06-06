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
      const credential = await tokenService.safeEnsureFreshCredential();

      logger.info('Twitch credential is available', {
        provider: credential.provider,
        purpose: credential.purpose,
        username: credential.username,
        userId: credential.user_id,
        expiresAt: credential.expires_at,
      });
    } finally {
      refreshing = false;
    }
  };

  return {
    async start() {
      await refresh();

      pollTimer = setInterval(() => {
        void refresh().catch((error) => {
          logger.error('Scheduled Twitch credential refresh failed', error);
        });
      }, runtimeConfig.tokenManager.pollIntervalMs);

      logger.info('Token manager service started', {
        pollIntervalMs: runtimeConfig.tokenManager.pollIntervalMs,
      });
    },
    async stop() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    },
  };
}
