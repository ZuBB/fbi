import type { BuffsRepository, PlayerBuffProjectionRow } from '../../../../infra/db/index.js';
import type { Logger } from '../../../../shared/services/logger.js';
import {
  PLAYER_BUFFS_STATE,
  type PlayerBuffsState,
} from '../../../../shared/protocol/current-buffs.js';
import { buildPlayerBuffProjection } from '../../../../infra/db/repositories/buffs-repository.js';
import type { MessageHandler, MessageHandlerResult } from '../_handler.interface.js';

const VERIFY_CURRENT_BUFFS_VALUE = 'verify-current-buffs';


const sortRows = (rows: PlayerBuffProjectionRow[]): PlayerBuffProjectionRow[] => rows.toSorted(
  (left, right): number => JSON.stringify(left).localeCompare(JSON.stringify(right)),
);

export const createVerifyCurrentBuffsHandler = ({
  buffsRepository,
  logger,
}: {
  buffsRepository: BuffsRepository;
  logger?: Logger;
}): MessageHandler => ({
  name: VERIFY_CURRENT_BUFFS_VALUE,
  handle(data): MessageHandlerResult {
    const meaning = data.transformedEvent.meaning;
    if (meaning?.objectType !== PLAYER_BUFFS_STATE) return data;

    const state = meaning.state as PlayerBuffsState;
    const expected = sortRows(buildPlayerBuffProjection(state.effects, Date.parse(state.observedAt)));
    const actual = sortRows(buffsRepository.findPlayerProjection());
    if (JSON.stringify(expected) !== JSON.stringify(actual)) {
      logger?.error('Current buffs differ from buffs summary', {
        event: 'buffs.projection_mismatch',
        addressee: data.transformedEvent.addressee,
        observedAt: state.observedAt,
        expected,
        actual,
      });
    }
    return data;
  },
});
