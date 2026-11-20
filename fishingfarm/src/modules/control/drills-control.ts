import type {
  ControlCommand,
  ControlEvent,
} from '../../shared/protocol/control.js';
import type { PlayerControl } from '../dispatcher/player-control.js';

type LiveSocket = { send(message: ControlEvent): void };

const SNAPSHOT_EVENT = 'drills.snapshot';
const RESULT_EVENT = 'drills.result';
const SNAPSHOT_COMMAND = 'drills.snapshot';
const START_COMMAND = 'drills.start';
const STOP_COMMAND = 'drills.stop';
const CHAT_COMMAND = 'chat.command';
const MANUAL_REQUEST_PREFIX = 'manual:';
const LOG_EVENT = 'bot.log';
const INFO_LEVEL = 'info';
const WARN_LEVEL = 'warn';

export const createDrillsSnapshotEvent = (
  drills: PlayerControl,
): ControlEvent => ({ type: SNAPSHOT_EVENT, snapshot: drills.snapshot() });

// Dispatcher-mode controls. Returns false for commands it does not own.
export const handleDrillsCommand = (
  drills: PlayerControl,
  socket: LiveSocket,
  message: ControlCommand,
  broadcast: (event: ControlEvent) => void,
): boolean => {
  if (message.type === SNAPSHOT_COMMAND) {
    socket.send(createDrillsSnapshotEvent(drills));
    return true;
  }

  if (message.type === START_COMMAND || message.type === STOP_COMMAND) {
    const result =
      message.type === START_COMMAND
        ? drills.start(
            message.requestId,
            message.drillId,
            message.playerId,
            message.options,
          )
        : drills.stop(message.requestId, message.drillId, message.playerId);

    socket.send({
      type: RESULT_EVENT,
      requestId: message.requestId,
      ...result,
    });
    broadcast(createDrillsSnapshotEvent(drills));
    return true;
  }

  if (message.type === CHAT_COMMAND) {
    const requestId =
      message.requestId ?? `${MANUAL_REQUEST_PREFIX}${Date.now()}`;
    const command = message.command ?? '';
    const result = drills.manualCommand(command, message.playerId);

    socket.send({ type: RESULT_EVENT, requestId, ...result });
    socket.send({
      type: LOG_EVENT,
      level: result.ok ? INFO_LEVEL : WARN_LEVEL,
      message: result.ok
        ? `Queued manual command: ${command.trim()}`
        : `Manual command not queued: ${result.error}`,
    });
    return true;
  }

  return false;
};
