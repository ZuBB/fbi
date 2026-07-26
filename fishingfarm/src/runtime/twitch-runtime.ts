import { getLogger, type Logger } from '@logtape/logtape';

import { createChatterService } from '../modules/chatter/chatter-service.js';
import { MessageScheduler } from '../modules/scheduler/index.js';
import { createTokenManagerService } from '../modules/token-manager/token-manager-service.js';
import {
  prepareRuntimeDatabase,
  registerRuntimeShutdown,
  startRuntimeService,
  type RuntimeService,
} from './lifecycle.js';

const logger = getLogger(['fishingfarm', 'system']);
const scopedLogger = (scope: string): Logger => getLogger(['fishingfarm', scope]);

export async function bootstrapTwitchRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  scheduler.recoverClaims();
  const services: RuntimeService[] = [];
  services.push(await startRuntimeService({
    name: 'token manager',
    service: createTokenManagerService({ db, logger: scopedLogger('auth') }),
  }));
  services.push(await startRuntimeService({
    name: 'chatter',
    service: createChatterService({
      db,
      logger,
      connectionLogger: scopedLogger('network'),
      auditLogger: scopedLogger('chat-audit'),
      scheduler,
    }),
  }));
  registerRuntimeShutdown('twitch', { db, services });

  logger.info('Twitch runtime started', { event: 'runtime.twitch_started' });
}
