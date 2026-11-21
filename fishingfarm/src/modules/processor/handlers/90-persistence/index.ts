import {
  BadCatchesRepository,
  BuffsRepository,
  FishCatchesRepository,
  GoodsRepository,
  ObservationsRepository,
  PlayersRepository,
  ProfileReconciliationsRepository,
  StatesRepository,
  WeatherRepository,
  type AppDatabase,
} from '../../../../infra/db/index.js';
import type { Logger } from '../../../../shared/services/logger.js';
import { createSeaBossRecorder } from '../../../sea-bosses/sea-boss-recorder.js';
import type { MessageHandler } from '../_handler.interface.js';
import { createOwnPlayerLookup } from '../_own-players.js';
import { createApplyAquariumCase } from './apply-aquarium.case.js';
import { createCountCaughtFishCase } from './count-caught-fish.case.js';
import { createHandleLocationBuffsPersistenceCase } from './handle-location-buffs.case.js';
import { createHandleWeatherHandler } from './handle-weather.case.js';
import { createProjectCurrentBuffsHandler } from './project-current-buffs.case.js';
import { createRecordBadCatchCase } from './record-bad-catch.case.js';
import { createRecordObservationCase } from './record-observation.case.js';
import { createRecordProfileReconciliationCase } from './record-profile-reconciliation.case.js';
import { createRecordSeaBossCase } from './record-sea-boss.case.js';
import { createSaveInventoryGoodsHandler } from './save-inventory-goods.case.js';
import { createSaveMarketGoodsHandler } from './save-market-goods.case.js';
import { createSaveStateHandler } from './save-state.case.js';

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
  const fishCatches = new FishCatchesRepository(db);
  const observations = new ObservationsRepository(db);
  const findOwnPlayer = createOwnPlayerLookup(db);

  return [
    createSaveMarketGoodsHandler({ goodsRepository, logger }),
    createSaveInventoryGoodsHandler({ goodsRepository, logger }),
    createHandleLocationBuffsPersistenceCase({
      buffsRepository,
      findOwnPlayer,
      logger,
    }),
    createHandleWeatherHandler(weatherRepository),
    createProjectCurrentBuffsHandler(buffsRepository, findOwnPlayer),
    createSaveStateHandler({ statesRepository }),
    createCountCaughtFishCase({ fishCatches, findOwnPlayer }),
    createRecordBadCatchCase({
      badCatches: new BadCatchesRepository(db),
      findOwnPlayer,
      logger,
      now,
    }),
    createRecordSeaBossCase(createSeaBossRecorder({ db, logger })),
    createApplyAquariumCase({
      fishCatches,
      findOwnPlayer,
      observations,
      now,
    }),
    // Before the reply is recorded, though it only reads earlier evidence.
    createRecordProfileReconciliationCase({
      findOwnPlayer,
      logger,
      now,
      observations,
      reconciliations: new ProfileReconciliationsRepository(db),
    }),
    createRecordObservationCase({
      now,
      observations,
      players: new PlayersRepository(db),
    }),
  ];
}
