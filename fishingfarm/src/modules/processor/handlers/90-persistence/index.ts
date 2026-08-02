import {
  BuffsRepository,
  GoodsRepository,
  StatesRepository,
  WeatherRepository,
  type AppDatabase,
} from '../../../../infra/db/index.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageHandler } from '../_handler.interface.js';
import { createHandleLocationBuffsPersistenceCase } from './handle-location-buffs.case.js';
import { createHandleWeatherHandler } from './handle-weather.case.js';
import { createProjectCurrentBuffsHandler } from './project-current-buffs.case.js';
import { createSaveCommandResponseStateHandler } from './save-command-response-state.case.js';
import { createSaveInventoryGoodsHandler } from './save-inventory-goods.case.js';
import { createSaveMarketGoodsHandler } from './save-market-goods.case.js';
import { createSaveStateHandler } from './save-state.case.js';
import { createVerifyCurrentBuffsHandler } from './verify-current-buffs.case.js';

export function createPersistenceCases({
  db,
  logger,
}: {
  db: AppDatabase;
  logger?: Logger;
}): MessageHandler[] {
  const buffsRepository = new BuffsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const statesRepository = new StatesRepository(db);
  const weatherRepository = new WeatherRepository(db);

  return [
    createSaveMarketGoodsHandler({ goodsRepository, logger }),
    createSaveInventoryGoodsHandler({ goodsRepository, logger }),
    createHandleLocationBuffsPersistenceCase({
      buffsRepository,
      logger,
      statesRepository,
    }),
    createHandleWeatherHandler(weatherRepository),
    createVerifyCurrentBuffsHandler({ buffsRepository, logger }),
    createProjectCurrentBuffsHandler(buffsRepository),
    createSaveCommandResponseStateHandler({ logger, statesRepository }),
    createSaveStateHandler({ statesRepository }),
  ];
}
