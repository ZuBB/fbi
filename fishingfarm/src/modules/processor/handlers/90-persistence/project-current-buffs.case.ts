import type { BuffsRepository } from '../../../../infra/db/index.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  PLAYER_BUFFS_STATE,
  TWO_DAY_EVENT_STATE,
  BOAT_STATE,
  SOURCE_BUFFS_STATE_PREFIX,
  twoDayEventCooldownPercent,
  type PlayerBuffsState,
  type SourceBuffsState,
  type TwoDayEventState,
} from '../../../../shared/protocol/current-buffs.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';
import type { PlayerLookup } from '../_own-players.js';

const PROJECT_CURRENT_BUFFS_VALUE = 'project-current-buffs';
const BOAT_VALUE = 'boat';
const REPLACE_VALUE = 'replace';

// Buffs, the boat, equipment, and cooked consumables belong to the addressed
// player; other people's messages in the channel are ignored.
const projectPlayerMeaning = (
  buffsRepository: BuffsRepository,
  playerId: string,
  meaning: StateMeaning,
): void => {
  if (meaning.objectType === PLAYER_BUFFS_STATE) {
    const state = meaning.state as PlayerBuffsState;
    buffsRepository.replacePlayerProjection(
      playerId,
      state.effects,
      Date.parse(state.observedAt),
    );
  } else if (meaning.objectType === BOAT_STATE) {
    const state = meaning.state as { effects: SourceBuffsState['effects'] };
    buffsRepository.replaceSourceProjection(
      playerId,
      BOAT_VALUE,
      state.effects,
    );
  } else if (meaning.objectType.startsWith(SOURCE_BUFFS_STATE_PREFIX)) {
    const state = meaning.state as SourceBuffsState;
    if (state.mode === REPLACE_VALUE)
      buffsRepository.replaceSourceProjection(
        playerId,
        state.source,
        state.effects,
      );
    else buffsRepository.recordConsumableApplication(playerId, state);
  }
};

export const createProjectCurrentBuffsHandler = (
  buffsRepository: BuffsRepository,
  findOwnPlayer: PlayerLookup,
): MessageHandler => ({
  name: PROJECT_CURRENT_BUFFS_VALUE,
  handle(data): MessageHandlerResult {
    const { addressee, meaning } = data.transformedEvent;
    if (!meaning) return data;
    // The two-day event is channel-wide.
    if (meaning.objectType === TWO_DAY_EVENT_STATE) {
      const event = meaning.state as TwoDayEventState;
      buffsRepository.replaceTwoDayEventProjection(
        Date.parse(event.validTill) > Date.now()
          ? twoDayEventCooldownPercent(event)
          : null,
      );
      return data;
    }
    const playerId = findOwnPlayer(addressee);
    if (playerId) projectPlayerMeaning(buffsRepository, playerId, meaning);
    return data;
  },
});
