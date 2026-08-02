import type { BuffsRepository } from '../../../../infra/db/index.js';
import {
  PLAYER_BUFFS_STATE,
  TWO_DAY_EVENT_STATE,
  BOAT_STATE,
  SOURCE_BUFFS_STATE_PREFIX,
  playerBuffSource,
  type PlayerBuffsState,
  type SourceBuffsState,
  type TwoDayEventState,
} from '../../../../shared/protocol/current-buffs.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const CALM_WEATHER_NAME = 'Штиль';

const PROJECT_CURRENT_BUFFS_VALUE = 'project-current-buffs';
const BOAT_VALUE = 'boat';
const REPLACE_VALUE = 'replace';

export const createProjectCurrentBuffsHandler = (
  buffsRepository: BuffsRepository,
): MessageHandler => ({
  name: PROJECT_CURRENT_BUFFS_VALUE,
  handle(data): MessageHandlerResult {
    const { addressee, meaning } = data.transformedEvent;
    if (meaning?.objectType === PLAYER_BUFFS_STATE && addressee) {
      const state = meaning.state as PlayerBuffsState;
      buffsRepository.replacePlayerProjection(
        state.effects,
        Date.parse(state.observedAt),
      );
    } else if (meaning?.objectType === TWO_DAY_EVENT_STATE) {
      const event = meaning.state as TwoDayEventState;
      buffsRepository.replaceTwoDayEventProjection(
        event.name === CALM_WEATHER_NAME &&
          Date.parse(event.validTill) > Date.now(),
      );
    } else if (meaning?.objectType === BOAT_STATE) {
      const state = meaning.state as { effects: SourceBuffsState['effects'] };
      buffsRepository.replaceSourceProjection(BOAT_VALUE, state.effects);
    } else if (meaning?.objectType.startsWith(SOURCE_BUFFS_STATE_PREFIX)) {
      const state = meaning.state as SourceBuffsState;
      if (state.mode === REPLACE_VALUE)
        buffsRepository.replaceSourceProjection(state.source, state.effects);
      else {
        const source = playerBuffSource(state.source);
        const existing = buffsRepository
          .findAllCurrent()
          .filter(
            (row): boolean =>
              row.buff_source === source ||
              row.buff_source.startsWith(`${source}:stack-`),
          );
        const existingEffects = existing.map(
          (
            row,
          ): {
            source: string;
            sourceLabel: string;
            type: SourceBuffsState['effects'][number]['type'];
            value: number;
            perStackValue: number;
            stackCount: number;
            validTill: null;
            rawSegment: string;
            usableForCooldown: boolean;
          } => ({
            source: state.source,
            sourceLabel: state.source,
            type: row.buff_type as SourceBuffsState['effects'][number]['type'],
            value: row.buff_value,
            perStackValue: row.buff_value,
            stackCount: 1,
            validTill: null,
            rawSegment: '',
            usableForCooldown: true,
          }),
        );
        buffsRepository.replaceSourceProjection(state.source, [
          ...existingEffects,
          ...state.effects,
        ]);
      }
    }
    return data;
  },
});
