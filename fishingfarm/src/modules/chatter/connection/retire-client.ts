import type { TmiClient } from '../chatter-types.js';

const ignoreConnect = (): void => {};

// Bun dispatches `close` synchronously from WebSocket.close(), so a reconnect
// the library starts on an open socket re-enters itself and leaves a second
// reconnect timer that client.close() cannot cancel. When that timer fires,
// connect() clears wasCloseCalled and opens a socket for a client nobody
// listens to, which then keeps itself alive. A retired client never connects.
export const retireClient = (client: TmiClient): void => {
  client.connect = ignoreConnect;
  client.close();
};
