import { CommandTimeoutError, ConnectionClosedError } from '@tmi.js/chat';

import { MILLISECONDS_PER_SECOND } from '../../../shared/constants/time.js';

const RECOVERING_VALUE = 'recovering';
const DEGRADED_VALUE = 'degraded';
const DELIVERY_UNKNOWN_VALUE = 'delivery-unknown';
const FAILED_VALUE = 'failed';

import type { Logger } from '../../../shared/index.js';
import type {
  ClaimedSchedulerMessage,
  MessageScheduler,
} from '../../scheduler/index.js';
import type {
  ChatterConnectionController,
  SendTarget,
} from '../connection/chatter-connection-controller.js';
import { isDuplicateDrop } from '../decisions/duplicate-drop.decision.js';
import { shouldRecoverAfterSendFailure } from '../decisions/send-failure-recovery.decision.js';
import { describeSendError } from '../decisions/twitch-timeout.decision.js';

type Options = {
  scheduler: MessageScheduler;
  connection: ChatterConnectionController;
  logger: Logger;
  now(): number;
  recover(reason: string): Promise<void>;
};

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
const handleConnectionFailure = (
  error: CommandTimeoutError | ConnectionClosedError,
  target: SendTarget,
  options: Options,
): void => {
  if (error instanceof ConnectionClosedError) {
    options.connection.transition(RECOVERING_VALUE);
    void options.recover(getErrorMessage(error));
    return;
  }

  options.connection.transition(DEGRADED_VALUE);
  const failures = options.connection.markAcknowledgementFailure();
  const snapshot = options.connection.getSnapshot();
  const status = target.client.connectionStatus;
  const lastActivity =
    Math.max(
      status.lastInboundAt ?? 0,
      status.lastPongReceivedAt ?? 0,
      snapshot.lastInboundAt ?? 0,
      snapshot.lastPongAt ?? 0,
    ) || undefined;
  const keepaliveWindowMs =
    (target.client.keepalive.pingIntervalSeconds +
      target.client.keepalive.pingTimeoutSeconds) *
    MILLISECONDS_PER_SECOND;
  if (
    shouldRecoverAfterSendFailure(
      error,
      failures,
      lastActivity,
      options.now(),
      keepaliveWindowMs,
    )
  ) {
    void options.recover(getErrorMessage(error));
  }
};

export const handleDeliveryError = (
  error: unknown,
  message: ClaimedSchedulerMessage,
  target: SendTarget,
  options: Options,
): 'delivery-unknown' | 'failed' => {
  const connectionFailure =
    error instanceof CommandTimeoutError ||
    error instanceof ConnectionClosedError;
  if (connectionFailure) handleConnectionFailure(error, target, options);
  const errorMessage = describeSendError(error);
  if (connectionFailure) {
    options.scheduler.markUnconfirmed(message, errorMessage);
  } else {
    options.scheduler.markFailed(message, errorMessage, isDuplicateDrop(error));
  }
  options.logger.error('Failed to send scheduled outgoing message', {
    messageId: message.id,
    lane: message.source,
    text: message.message,
    reason: errorMessage,
    error,
  });
  return connectionFailure ? DELIVERY_UNKNOWN_VALUE : FAILED_VALUE;
};
