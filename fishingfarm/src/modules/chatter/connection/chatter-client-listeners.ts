import { AuthenticationError, type Channel } from '@tmi.js/chat';

import type { Logger } from '../../../shared/index.js';
import type {
  ChannelModeration,
  MessageEvent,
  TmiClient,
} from '../chatter-types.js';
import { toChatterConnectionState } from '../decisions/connection-state.decision.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';
import { getSocketErrorMetadata } from './connection-diagnostics.js';
import { registerModeration } from './moderation-listener.js';

type Disposer = () => void;
// The parts of a raw IRC line a refusal check reads.
type RawIrcLine = {
  command: string;
  tags: object;
  params: readonly unknown[];
};
type Handlers = {
  connection: ChatterConnectionController;
  expectedChannelLogin: string;
  logger: Logger;
  connectionLogger: Logger;
  handleMessage(client: TmiClient, event: MessageEvent): Promise<void>;
  recover(reason: string, replaceImmediately?: boolean): Promise<void>;
  // Returns true when credential handling takes over from recovery.
  handleAuthenticationError(error: AuthenticationError): boolean;
  armWatchdog(reason: string): void;
  // Twitch refused to let this account send; the reason is the NOTICE msg-id.
  handleRefusal(reason: string, message: string): void;
  // Twitch timed this account out; the text names the seconds left.
  handleTimeout(message: string): void;
  // A timeout or ban of any account in the channel.
  handleModeration(event: ChannelModeration): void;
  // Any other NOTICE, such as a refused message, which otherwise only shows
  // as a missing USERSTATE.
  reportNotice(reason: string, message: string): void;
  markRecoveryReady(): void;
  wakeSender(): void;
};

const MESSAGE_VALUE = 'message';
const CONNECT_VALUE = 'connect';
const STATE_CHANGE_VALUE = 'stateChange';
const JOIN_VALUE = 'join';
const JOINING_VALUE = 'joining';
const PART_VALUE = 'part';
const DISCONNECTED_VALUE = 'disconnected';
const CLOSE_VALUE = 'close';
const RECOVERING_VALUE = 'recovering';
const RECONNECTING_VALUE = 'reconnecting';
const SOCKET_ERROR_VALUE = 'socketError';
const READY_VALUE = 'ready';
const ERROR_VALUE = 'error';
const PONG_VALUE = 'pong';
const IRC_MESSAGE_VALUE = 'ircMessage';
const NOTICE_COMMAND = 'NOTICE';
// A timeout ends by itself, such as a game mute, so it is not a refusal.
const TIMED_OUT_NOTICE = 'msg_timedout';

// NOTICE msg-ids that mean this account cannot send until something changes,
// such as phone verification. Duplicates and slow mode are not refusals.
const ACCOUNT_REFUSALS = new Set([
  'msg_banned',
  'msg_banned_phone_number_alias',
  'msg_channel_suspended',
  'msg_requires_verified_phone_number',
  'msg_suspended',
  'msg_verified_email',
  'msg_warned',
]);

const getErrorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const registerMessage = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: MessageEvent): void => {
    if (handlers.connection.isActive(client)) {
      void handlers.handleMessage(client, event);
    }
  };

  client.on(MESSAGE_VALUE, listener);
  return (): void => {
    client.off(MESSAGE_VALUE, listener);
  };
};

const registerConnect = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (): void => {
    if (handlers.connection.isActive(client)) {
      handlers.connectionLogger.debug('Twitch IRC connected');
    }
  };
  client.on(CONNECT_VALUE, listener);
  return (): void => {
    client.off(CONNECT_VALUE, listener);
  };
};

const registerStateChange = (
  client: TmiClient,
  handlers: Handlers,
): Disposer => {
  const listener = ({
    current,
    generation,
  }: {
    current: TmiClient['state'];
    generation: number;
  }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.setGeneration(generation);
    const joined = handlers.connection.getSnapshot().joinedExpectedChannel;
    handlers.connection.transition(toChatterConnectionState(current, joined));
  };
  client.on(STATE_CHANGE_VALUE, listener);
  return (): void => {
    client.off(STATE_CHANGE_VALUE, listener);
  };
};

const registerJoin = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = ({ channel }: { channel: Channel }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.debug(
      'Twitch IRC joined channel',
      channel.toString(),
    );
    if (channel.login !== handlers.expectedChannelLogin) return;
    handlers.connection.markJoined(client);
    handlers.markRecoveryReady();
    handlers.wakeSender();
  };
  client.on(JOIN_VALUE, listener);
  return (): void => {
    client.off(JOIN_VALUE, listener);
  };
};

const registerPart = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = ({ channel }: { channel: Channel }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.warn(
      'Twitch IRC left channel',
      channel.toString(),
    );
    if (channel.login !== handlers.expectedChannelLogin) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition(JOINING_VALUE);
    handlers.armWatchdog(`parted ${channel.toString()}`);
  };
  client.on(PART_VALUE, listener);
  return (): void => {
    client.off(PART_VALUE, listener);
  };
};

type CloseEvent = {
  reason: string;
  code: number;
  wasCloseCalled: boolean;
  wasClean?: boolean;
  generation: number;
  lastInboundAt?: number;
};
const registerClose = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: CloseEvent): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition(DISCONNECTED_VALUE);
    handlers.connectionLogger.warn('Twitch IRC disconnected', {
      reason: event.reason,
      code: event.code,
      wasCloseCalled: event.wasCloseCalled,
      wasClean: event.wasClean,
      generation: event.generation,
      transportLastInboundAt: event.lastInboundAt,
    });
    const reason = event.reason || `socket closed with code ${event.code}`;
    handlers.armWatchdog(reason);
    if (!event.wasCloseCalled) void handlers.recover(reason);
  };
  client.on(CLOSE_VALUE, listener);
  return (): void => {
    client.off(CLOSE_VALUE, listener);
  };
};

type ReconnectingEvent = {
  attempts: number;
  waitTime: number;
  reason: string;
  generation: number;
  scheduledAt: number;
};
const registerReconnecting = (
  client: TmiClient,
  handlers: Handlers,
): Disposer => {
  const listener = (event: ReconnectingEvent): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition(RECOVERING_VALUE);
    handlers.connectionLogger.warn('Twitch IRC reconnecting', { ...event });
    handlers.armWatchdog(event.reason);
    // Replace even a client that is still starting: letting the library
    // finish this reconnect can open a second socket (see retire-client.ts).
    void handlers.recover(event.reason, true);
  };
  client.on(RECONNECTING_VALUE, listener);
  return (): void => {
    client.off(RECONNECTING_VALUE, listener);
  };
};

const registerSocketError = (
  client: TmiClient,
  handlers: Handlers,
): Disposer => {
  const listener = (event: Event): void => {
    if (!handlers.connection.isActive(client)) return;
    const generation = client.connectionStatus.generation;
    const state = client.connectionStatus.state;
    const metadata = { ...getSocketErrorMetadata(event), generation, state };

    handlers.connectionLogger.error('Twitch IRC socket error', metadata);
  };

  client.on(SOCKET_ERROR_VALUE, listener);

  return (): void => {
    client.off(SOCKET_ERROR_VALUE, listener);
  };
};

const registerError = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (error: Error): void => {
    if (!handlers.connection.isActive(client)) return;

    handlers.connectionLogger.error('Twitch IRC client error', {
      name: error.name,
      message: getErrorMessage(error),
      generation: client.connectionStatus.generation,
      state: client.connectionStatus.state,
      error,
    });

    if (error instanceof AuthenticationError) {
      const authenticationError: AuthenticationError = error;
      if (handlers.handleAuthenticationError(authenticationError)) return;
      void handlers.recover(
        getErrorMessage(error),
        !authenticationError.transient,
      );
      return;
    }
    if (handlers.connection.getSnapshot().state === READY_VALUE) return;

    void handlers.recover(getErrorMessage(error), false);
  };

  client.on(ERROR_VALUE, listener);
  return (): void => {
    client.off(ERROR_VALUE, listener);
  };
};

const registerRefusals = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (ircMessage: RawIrcLine): void => {
    if (!handlers.connection.isActive(client)) return;
    if (ircMessage.command !== NOTICE_COMMAND) return;
    const tags = ircMessage.tags as { msgId?: unknown };
    const msgId = typeof tags.msgId === 'string' ? tags.msgId : null;
    if (!msgId) return;
    const [text] = ircMessage.params;
    const message = typeof text === 'string' ? text : '';
    if (msgId === TIMED_OUT_NOTICE) handlers.handleTimeout(message);
    else if (ACCOUNT_REFUSALS.has(msgId)) {
      handlers.handleRefusal(msgId, message);
    } else handlers.reportNotice(msgId, message);
  };

  client.on(IRC_MESSAGE_VALUE, listener);
  return (): void => {
    client.off(IRC_MESSAGE_VALUE, listener);
  };
};

const registerPong = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markPong();
    handlers.connectionLogger.trace('Twitch IRC pong', {
      latencyMs: client.keepalive.latencyMs,
      generation: client.connectionStatus.generation,
      lastInboundAt: client.connectionStatus.lastInboundAt,
      consecutiveAcknowledgementFailures:
        handlers.connection.getSnapshot().consecutiveAcknowledgementFailures,
    });
  };

  client.on(PONG_VALUE, listener);
  return (): void => {
    client.off(PONG_VALUE, listener);
  };
};

export const attachChatterClientListeners = (
  client: TmiClient,
  handlers: Handlers,
): Disposer => {
  const disposers = [
    registerMessage(client, handlers),
    registerConnect(client, handlers),
    registerStateChange(client, handlers),
    registerJoin(client, handlers),
    registerPart(client, handlers),
    registerClose(client, handlers),
    registerReconnecting(client, handlers),
    registerSocketError(client, handlers),
    registerError(client, handlers),
    registerPong(client, handlers),
    registerRefusals(client, handlers),
    registerModeration(client, handlers),
  ];

  return (): void => {
    for (const dispose of disposers) dispose();
  };
};
