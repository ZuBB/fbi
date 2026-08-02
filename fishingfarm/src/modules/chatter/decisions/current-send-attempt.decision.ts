import type { TmiClient } from '../chatter-types.js';

export const isCurrentSendAttempt = (
  capturedClient: TmiClient,
  currentClient: TmiClient | null,
  capturedGeneration: number,
  ready: boolean,
): boolean =>
  capturedClient === currentClient &&
  capturedClient.connectionStatus.generation === capturedGeneration &&
  ready;
