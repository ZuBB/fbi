import type { StatesRepository } from '../../../../infra/db/index.js';
import type { MessageEventEnvelope } from '../../../../shared/protocol/chat.js';
import {
  PLAYER_WATER_POSITION_STATE,
  positionFromEvidence,
} from '../../../../shared/protocol/player-water-position.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const HANDLER_NAME = 'project-player-water-position';

const normalizePlayer = (addressee: string): string => addressee.toLowerCase();

export const createProjectPlayerWaterPositionCase = (
  repository: StatesRepository,
): MessageHandler => ({
  name: HANDLER_NAME,
  async handle(data: MessageEventEnvelope): Promise<MessageHandlerResult> {
    const { addressee, messageType } = data.transformedEvent;
    if (!addressee || !messageType) return data;
    const position = positionFromEvidence(messageType);
    if (!position) return data;
    await repository.upsertPlayerState({
      changedAt: data.occuredAt,
      objectType: PLAYER_WATER_POSITION_STATE,
      player: normalizePlayer(addressee),
      state: JSON.stringify({
        position,
        observedAt: data.occuredAt,
        evidence: messageType,
      }),
    });
    return data;
  },
});
