import type { ChatterConnectionState, TmiClient } from '../chatter-types.js';

export const toChatterConnectionState = (
  transportState: TmiClient['state'],
  joinedExpectedChannel: boolean,
): ChatterConnectionState => {
  if (transportState === 'ready') return joinedExpectedChannel ? 'ready' : 'joining';
  if (transportState === 'reconnecting') return 'recovering';
  if (transportState === 'connecting') return 'connecting';
  if (transportState === 'authenticating' || transportState === 'connected') return 'authenticating';
  if (transportState === 'joining') return 'joining';
  return 'disconnected';
};
