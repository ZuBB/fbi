import type { Logger } from '@logtape/logtape';

import {
  AuthClientsRepository,
  AuthCredentialsRepository,
  PlayersRepository,
  type AppDatabase,
  type Player,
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

// The main player's connection reads chat, so it starts first.
const loadPlayers = (db: AppDatabase): Player[] => {
  const players = new PlayersRepository(db)
    .listEnabled()
    .toSorted((a, b): number => Number(b.isMain) - Number(a.isMain));
  if (!players[0]?.isMain) {
    throw new Error(
      'No enabled main player; add one with bun run players:add @login --main',
    );
  }
  return players;
};

// Each player has its own token service, shared by its token manager and its
// chat connection, so only one refresh per account is ever in flight. A
// player whose credential fails is suspended without affecting the others.
const startPlayer = async (
  db: AppDatabase,
  scheduler: MessageScheduler,
  player: Player,
): Promise<RuntimeService[]> => {
  const clients = new AuthClientsRepository(db);
  const tokens = new TwitchTokenService({
    account: { login: player.login, userId: player.twitchUserId },
    loadClient: (): ReturnType<AuthClientsRepository['find']> =>
      clients.find(runtimeConfig.tokenManager.provider),
    repository: new AuthCredentialsRepository(db),
    logger: scopedLogger(TOKEN_MANAGER_VALUE),
  });
  const tokenManager = await startRuntimeService({
    name: `${TOKEN_MANAGER_VALUE} ${player.id}`,
    service: createTokenManagerService({
      logger: scopedLogger(TOKEN_MANAGER_VALUE),
      tokens,
    }),
  });
  const chatter = await startRuntimeService({
    name: `${CHATTER_VALUE} ${player.id}`,
    service: createChatterService({ logger, player, scheduler, tokens }),
  });
  return [tokenManager, chatter];
};

export async function bootstrapTwitchRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const services: RuntimeService[] = [];
  const players = loadPlayers(db);

  scheduler.recoverClaims();
  for (const player of players) {
    services.push(...(await startPlayer(db, scheduler, player)));
  }

  registerRuntimeShutdown(TWITCH_VALUE, { db, services });

  logger.info('Twitch runtime started', {
    players: players.map((player): string => player.id),
  });
}
