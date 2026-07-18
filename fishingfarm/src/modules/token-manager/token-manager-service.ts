import { AuthCredentialsRepository } from '../../infra/db/index.js';
import { runtimeConfig } from '../../shared/config/runtime.js';
import type { ServiceDependencies } from '../../shared/types/service-dependencies.js';
import { TwitchTokenService } from './twitch-token-service.js';

export function createTokenManagerService({ db, logger }: ServiceDependencies): { start(): Promise<void>; stop(): Promise<void>; } {
  const repository = new AuthCredentialsRepository(db);
  const tokenService = new TwitchTokenService({ repository, logger });
  let pollTimer: ReturnType<typeof setInterval> | null = null;
  let refreshing = false;

  const refresh = async (): Promise<void> => {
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
    async start(): Promise<void> {
      await refresh();
      const pollIntervalMs = runtimeConfig.tokenManager.pollIntervalMs;

      pollTimer = setInterval((): void => {
        void refresh().catch((error): void => {
          logger.error({ event: 'auth.refresh_failed', error }, 'Scheduled Twitch credential refresh failed');
        });
      }, pollIntervalMs);

      logger.info({ event: 'auth.started', pollIntervalMs }, 'Token manager service started');
    },
    async stop(): Promise<void> {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    },
  };
}
