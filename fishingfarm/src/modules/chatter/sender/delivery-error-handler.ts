import { CommandTimeoutError, ConnectionClosedError } from '@tmi.js/chat';

import type { Logger } from '../../../shared/index.js';
import type { ClaimedSchedulerMessage, MessageScheduler } from '../../scheduler/index.js';
import { shouldRecoverAfterSendFailure } from '../decisions/send-failure-recovery.decision.js';
import type { ChatterConnectionController, SendTarget } from '../connection/chatter-connection-controller.js';

type Options = {
  scheduler: MessageScheduler;
  connection: ChatterConnectionController;
  logger: Logger;
  auditLogger: Logger;
  now(): number;
  recover(reason: string): Promise<void>;
};

const getErrorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);
const metadata = (message: ClaimedSchedulerMessage, generation: number): Record<string, unknown> => ({
  direction: 'outgoing', channel: message.channel, messageId: message.id,
  text: message.message, generation,
});

const handleConnectionFailure = (
  error: CommandTimeoutError | ConnectionClosedError,
  target: SendTarget,
  options: Options,
): void => {
  if (error instanceof ConnectionClosedError) {
    options.connection.transition('recovering');
    void options.recover(getErrorMessage(error));
    return;
  }

  options.connection.transition('degraded');
  const failures = options.connection.markAcknowledgementFailure();
  const snapshot = options.connection.getSnapshot();
  const status = target.client.connectionStatus;
  const lastActivity = Math.max(
    status.lastInboundAt ?? 0, status.lastPongReceivedAt ?? 0,
    snapshot.lastInboundAt ?? 0, snapshot.lastPongAt ?? 0,
  ) || undefined;
  const keepaliveWindowMs = (
    target.client.keepalive.pingIntervalSeconds + target.client.keepalive.pingTimeoutSeconds
  ) * 1000;
  if (shouldRecoverAfterSendFailure(error, failures, lastActivity, options.now(), keepaliveWindowMs)) {
    void options.recover(getErrorMessage(error));
  }
};

export const handleDeliveryError = (
  error: unknown,
  message: ClaimedSchedulerMessage,
  target: SendTarget,
  options: Options,
): 'delivery-unknown' | 'failed' => {
  const connectionFailure = error instanceof CommandTimeoutError || error instanceof ConnectionClosedError;
  if (connectionFailure) handleConnectionFailure(error, target, options);
  const errorMessage = getErrorMessage(error);
  if (connectionFailure) {
    options.scheduler.markDeliveryUnknown(message, errorMessage);
    options.auditLogger.warn('Outgoing chat message delivery unknown', {
      ...metadata(message, target.generation), stage: 'delivery_unknown',
      deliveryStatus: 'delivery_unknown', error,
    });
  } else {
    options.scheduler.markFailed(message, errorMessage);
    options.auditLogger.error('Outgoing chat message failed', {
      ...metadata(message, target.generation), stage: 'failed', deliveryStatus: 'failed', error,
    });
  }
  options.logger.error('Failed to send scheduled outgoing message', { event: 'chat.send_failed', messageId: message.id, error });
  return connectionFailure ? 'delivery-unknown' : 'failed';
};
