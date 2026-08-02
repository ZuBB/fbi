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

const FISHINGFARM_VALUE = 'fishingfarm';
const TOKEN_MANAGER_VALUE = 'token-manager';
const CHATTER_VALUE = 'chatter';
const TWITCH_VALUE = 'twitch';

const logger = getLogger(['fishingfarm', 'system']);
const scopedLogger = (scope: string): Logger =>
  getLogger([FISHINGFARM_VALUE, scope]);

export async function bootstrapTwitchRuntime(): Promise<void> {
  const db = await prepareRuntimeDatabase();
  const scheduler = new MessageScheduler(db, scopedLogger('scheduler'));
  const services: RuntimeService[] = [];

  scheduler.recoverClaims();
  services.push(
    await startRuntimeService({
      name: TOKEN_MANAGER_VALUE,
      service: createTokenManagerService({
        db,
        logger: scopedLogger(TOKEN_MANAGER_VALUE),
      }),
    }),
  );
  services.push(
    await startRuntimeService({
      name: CHATTER_VALUE,
      service: createChatterService({
        db,
        logger,
        scheduler,
      }),
    }),
  );

  registerRuntimeShutdown(TWITCH_VALUE, { db, services });

  logger.info('Twitch runtime started');
}
