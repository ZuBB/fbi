import type { Logger } from '@logtape/logtape';

import {
  AuthClientsRepository,
  AuthCredentialsRepository,
  PlayersRepository,
} from '../infra/db/index.js';
import { createChatterService } from '../modules/chatter/chatter-service.js';
import { MessageScheduler } from '../modules/scheduler/index.js';
import { createTokenManagerService } from '../modules/token-manager/token-manager-service.js';
import { TwitchTokenService } from '../modules/token-manager/twitch-token-service.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import { getAppLogger, getSystemLogger } from '../shared/services/logger.js';
import {
  prepareRuntimeDatabase,
  registerRuntimeShutdown,
  startRuntimeService,
  type RuntimeService,
} from './lifecycle.js';

export const TWITCH_VALUE = 'twitch';
const TOKEN_MANAGER_VALUE = 'token-manager';
const CHATTER_VALUE = 'chatter';

const logger = getSystemLogger();
const scopedLogger = (scope: string): Logger => getAppLogger(scope);

export async function bootstrapTwitchRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const services: RuntimeService[] = [];
  const main = new PlayersRepository(db).findMain();
  if (!main) {
    throw new Error(
      'No main player; add one with bun run players:add @login --main',
    );
  }
  const clients = new AuthClientsRepository(db);
  // One token service per account, shared by the token manager and chat, so
  // only one refresh is ever in flight.
  const tokens = new TwitchTokenService({
    account: { login: main.login, userId: main.twitchUserId },
    loadClient: (): ReturnType<AuthClientsRepository['find']> =>
      clients.find(runtimeConfig.tokenManager.provider),
    repository: new AuthCredentialsRepository(db),
    logger: scopedLogger(TOKEN_MANAGER_VALUE),
  });

  scheduler.recoverClaims();
  services.push(
    await startRuntimeService({
      name: TOKEN_MANAGER_VALUE,
      service: createTokenManagerService({
        logger: scopedLogger(TOKEN_MANAGER_VALUE),
        tokens,
      }),
    }),
  );
  services.push(
    await startRuntimeService({
      name: CHATTER_VALUE,
      service: createChatterService({ logger, scheduler, tokens }),
    }),
  );

  registerRuntimeShutdown(TWITCH_VALUE, { db, services });

  logger.info('Twitch runtime started');
}
