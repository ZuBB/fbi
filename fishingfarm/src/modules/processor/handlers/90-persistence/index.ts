import {
  BuffsRepository,
  GoodsRepository,
  ObservationsRepository,
  OccupationSnapshotsRepository,
  PlayersRepository,
  StatesRepository,
  WeatherRepository,
  type AppDatabase,
} from '../../../../infra/db/index.js';
import type { Logger } from '../../../../shared/services/logger.js';
import type { MessageHandler } from '../_handler.interface.js';
import { createHandleLocationBuffsPersistenceCase } from './handle-location-buffs.case.js';
import { createHandleOccupationSnapshotsCase } from './handle-occupation-snapshots.case.js';
import { createHandleWeatherHandler } from './handle-weather.case.js';
import { createProjectCurrentBuffsHandler } from './project-current-buffs.case.js';
import { createProjectPlayerWaterPositionCase } from './project-player-water-position.case.js';
import { createRecordObservationCase } from './record-observation.case.js';
import { createSaveCommandResponseStateHandler } from './save-command-response-state.case.js';
import { createSaveInventoryGoodsHandler } from './save-inventory-goods.case.js';
import { createSaveMarketGoodsHandler } from './save-market-goods.case.js';
import { createSaveStateHandler } from './save-state.case.js';
import { createVerifyCurrentBuffsHandler } from './verify-current-buffs.case.js';

export function createPersistenceCases({
  db,
  logger,
  now = (): Date => new Date(),
}: {
  db: AppDatabase;
  logger?: Logger;
  now?: () => Date;
}): MessageHandler[] {
  const buffsRepository = new BuffsRepository(db);
  const goodsRepository = new GoodsRepository(db);
  const statesRepository = new StatesRepository(db);
  const weatherRepository = new WeatherRepository(db);
  const occupationSnapshotsRepository = new OccupationSnapshotsRepository(db);

  return [
    createSaveMarketGoodsHandler({ goodsRepository, logger }),
    createSaveInventoryGoodsHandler({ goodsRepository, logger }),
    createHandleLocationBuffsPersistenceCase({
      buffsRepository,
      logger,
      statesRepository,
    }),
    createHandleWeatherHandler(weatherRepository),
    createHandleOccupationSnapshotsCase(occupationSnapshotsRepository),
    createProjectPlayerWaterPositionCase(statesRepository),
    createVerifyCurrentBuffsHandler({ buffsRepository, logger }),
    createProjectCurrentBuffsHandler(buffsRepository),
    createSaveCommandResponseStateHandler({ logger, statesRepository }),
    createSaveStateHandler({ statesRepository }),
    createRecordObservationCase({
      now,
      observations: new ObservationsRepository(db),
      players: new PlayersRepository(db),
    }),
  ];
}
