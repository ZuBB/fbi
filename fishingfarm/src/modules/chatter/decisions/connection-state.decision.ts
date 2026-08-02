import type { ChatterConnectionState, TmiClient } from '../chatter-types.js';

const READY_VALUE = 'ready';
const JOINING_VALUE = 'joining';
const RECONNECTING_VALUE = 'reconnecting';
const RECOVERING_VALUE = 'recovering';
const CONNECTING_VALUE = 'connecting';
const AUTHENTICATING_VALUE = 'authenticating';
const CONNECTED_VALUE = 'connected';
const DISCONNECTED_VALUE = 'disconnected';

export const toChatterConnectionState = (
  transportState: TmiClient['state'],
  joinedExpectedChannel: boolean,
): ChatterConnectionState => {
  if (transportState === READY_VALUE)
    return joinedExpectedChannel ? READY_VALUE : JOINING_VALUE;
  if (transportState === RECONNECTING_VALUE) return RECOVERING_VALUE;
  if (transportState === CONNECTING_VALUE) return CONNECTING_VALUE;
  if (
    transportState === AUTHENTICATING_VALUE ||
    transportState === CONNECTED_VALUE
  )
    return AUTHENTICATING_VALUE;
  if (transportState === JOINING_VALUE) return JOINING_VALUE;
  return DISCONNECTED_VALUE;
};
