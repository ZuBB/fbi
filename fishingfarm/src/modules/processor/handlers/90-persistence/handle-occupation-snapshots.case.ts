import type {
  OccupationName,
  OccupationSnapshotsRepository,
} from '../../../../infra/db/index.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../../../../shared/constants/time.js';
import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from '../_handler.interface.js';

const PRIMARY_VALUE = 'primary';
const DEFAULT_DURATION_MINUTES = 5;
const MAX_DURATION_MINUTES = 120;
const DURATION_STEP_MINUTES = 5;
const SAILING_VALUE = 'sailing';
const HANDLER_NAME = 'handle-occupation-snapshots';

const START_OCCUPATIONS = new Map<BotsMessageType, OccupationName>([
  [BotsMessageType.BOAT_LEFT_MARINA, SAILING_VALUE],
  [BotsMessageType.MINING_STARTED, 'digging'],
  [BotsMessageType.GATHERING_STARTED, 'gathering'],
]);

const END_OCCUPATIONS = new Map<BotsMessageType, OccupationName>([
  [BotsMessageType.MINING_RETURNED, 'digging'],
  [BotsMessageType.GATHERING_RETURNED, 'gathering'],
  [BotsMessageType.RETURN_FROM_FISHING, SAILING_VALUE],
  [BotsMessageType.END_FISHING, SAILING_VALUE],
  [BotsMessageType.PUSHED_TO_SHORE, SAILING_VALUE],
]);

const normalizePlayer = (addressee: string): string =>
  addressee.replace(/^@/u, '').toLowerCase();

const parseDurationMinutes = (message: string): number => {
  const rawDuration = message.match(/ на (\S+) хв/u)?.[1];
  if (!rawDuration || !/^\d+$/u.test(rawDuration))
    return DEFAULT_DURATION_MINUTES;
  const duration = Number(rawDuration);
  return duration >= DURATION_STEP_MINUTES &&
    duration <= MAX_DURATION_MINUTES &&
    duration % DURATION_STEP_MINUTES === 0
    ? duration
    : DEFAULT_DURATION_MINUTES;
};

const getFinishingAt = (
  occupation: OccupationName,
  startedAt: string,
  message: string,
): string | null => {
  if (occupation === SAILING_VALUE) return null;
  return new Date(
    Date.parse(startedAt) +
      parseDurationMinutes(message) *
        SECONDS_PER_MINUTE *
        MILLISECONDS_PER_SECOND,
  ).toISOString();
};

export const createHandleOccupationSnapshotsCase = (
  repository: OccupationSnapshotsRepository,
): MessageHandler => ({
  name: HANDLER_NAME,
  handle(data): MessageHandlerResult {
    const { addressee, messageType, message } = data.transformedEvent;
    if (!addressee || !messageType) return data;
    const player = normalizePlayer(addressee);
    const startedOccupation = START_OCCUPATIONS.get(messageType);
    if (startedOccupation) {
      repository.upsert({
        player,
        type: PRIMARY_VALUE,
        occupationName: startedOccupation,
        startedAt: data.occuredAt,
        finishingAt: getFinishingAt(startedOccupation, data.occuredAt, message),
      });
      return data;
    }
    const endedOccupation = END_OCCUPATIONS.get(messageType);
    if (endedOccupation)
      repository.deleteMatching(player, PRIMARY_VALUE, endedOccupation);
    return data;
  },
});
