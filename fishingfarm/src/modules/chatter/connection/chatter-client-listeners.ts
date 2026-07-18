import { AuthenticationError, type Channel } from '@tmi.js/chat';

import type { LoggerInstance } from '../../../shared/index.js';
import { toChatterConnectionState } from '../decisions/connection-state.decision.js';
import type { MessageEvent, TmiClient } from '../chatter-types.js';
import type { ChatterConnectionController } from './chatter-connection-controller.js';
import { getSocketErrorMetadata } from './connection-diagnostics.js';

type Handlers = {
  connection: ChatterConnectionController;
  expectedChannelLogin: string;
  logger: LoggerInstance;
  connectionLogger: LoggerInstance;
  handleMessage(client: TmiClient, event: MessageEvent): Promise<void>;
  recover(reason: string, replaceImmediately?: boolean): Promise<void>;
  armWatchdog(reason: string): void;
  markRecoveryReady(): void;
  wakeSender(): void;
};

type Disposer = () => void;
const getErrorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error);

const registerMessage = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: MessageEvent): void => {
    if (handlers.connection.isActive(client)) void handlers.handleMessage(client, event);
  };
  client.on('message', listener);
  return (): void => { client.off('message', listener); };
};

const registerConnect = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (): void => {
    if (handlers.connection.isActive(client)) {
      handlers.connectionLogger.debug({ event: 'twitch.connected' }, 'Twitch IRC connected');
    }
  };
  client.on('connect', listener);
  return (): void => { client.off('connect', listener); };
};

const registerStateChange = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = ({ current, generation }: { current: TmiClient['state']; generation: number }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.setGeneration(generation);
    const joined = handlers.connection.getSnapshot().joinedExpectedChannel;
    handlers.connection.transition(toChatterConnectionState(current, joined));
  };
  client.on('stateChange', listener);
  return (): void => { client.off('stateChange', listener); };
};

const registerJoin = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = ({ channel }: { channel: Channel }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.debug({ event: 'twitch.channel_joined', channel: channel.toString() },
      'Twitch IRC joined channel');
    if (channel.login !== handlers.expectedChannelLogin) return;
    handlers.connection.markJoined(client);
    handlers.markRecoveryReady();
    handlers.wakeSender();
  };
  client.on('join', listener);
  return (): void => { client.off('join', listener); };
};

const registerPart = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = ({ channel }: { channel: Channel }): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.warn({ event: 'twitch.channel_left', channel: channel.toString() },
      'Twitch IRC left channel');
    if (channel.login !== handlers.expectedChannelLogin) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition('joining');
    handlers.armWatchdog(`parted ${channel.toString()}`);
  };
  client.on('part', listener);
  return (): void => { client.off('part', listener); };
};

type CloseEvent = {
  reason: string; code: number; wasCloseCalled: boolean; wasClean?: boolean;
  generation: number; lastInboundAt?: number;
};
const registerClose = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: CloseEvent): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition('disconnected');
    handlers.connectionLogger.warn({
      event: 'twitch.disconnected',
      reason: event.reason, code: event.code, wasCloseCalled: event.wasCloseCalled,
      wasClean: event.wasClean, generation: event.generation,
      transportLastInboundAt: event.lastInboundAt,
    }, 'Twitch IRC disconnected');
    const reason = event.reason || `socket closed with code ${event.code}`;
    handlers.armWatchdog(reason);
    if (!event.wasCloseCalled) void handlers.recover(reason);
  };
  client.on('close', listener);
  return (): void => { client.off('close', listener); };
};

type ReconnectingEvent = {
  attempts: number; waitTime: number; reason: string; generation: number; scheduledAt: number;
};
const registerReconnecting = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: ReconnectingEvent): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markNotJoined();
    handlers.connection.transition('recovering');
    handlers.connectionLogger.warn({ event: 'twitch.reconnecting', ...event }, 'Twitch IRC reconnecting');
    handlers.armWatchdog(event.reason);
    void handlers.recover(event.reason);
  };
  client.on('reconnecting', listener);
  return (): void => { client.off('reconnecting', listener); };
};

const registerSocketError = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (event: Event): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.error({
      event: 'twitch.socket_error',
      ...getSocketErrorMetadata(event), generation: client.connectionStatus.generation,
      state: client.connectionStatus.state,
    }, 'Twitch IRC socket error');
  };
  client.on('socketError', listener);
  return (): void => { client.off('socketError', listener); };
};

const registerError = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (error: Error): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connectionLogger.error({
      event: 'twitch.client_error',
      name: error.name, message: getErrorMessage(error), generation: client.connectionStatus.generation,
      state: client.connectionStatus.state, error,
    }, 'Twitch IRC client error');
    if (!(error instanceof AuthenticationError) && handlers.connection.getSnapshot().state === 'ready') return;
    const replace = error instanceof AuthenticationError
      && !(error as AuthenticationError).transient;
    void handlers.recover(getErrorMessage(error), replace);
  };
  client.on('error', listener);
  return (): void => { client.off('error', listener); };
};

const registerPong = (client: TmiClient, handlers: Handlers): Disposer => {
  const listener = (): void => {
    if (!handlers.connection.isActive(client)) return;
    handlers.connection.markPong();
    handlers.connectionLogger.trace({
      event: 'twitch.pong',
      latencyMs: client.keepalive.latencyMs,
      generation: client.connectionStatus.generation,
      lastInboundAt: client.connectionStatus.lastInboundAt,
      consecutiveAcknowledgementFailures:
        handlers.connection.getSnapshot().consecutiveAcknowledgementFailures,
    }, 'Twitch IRC pong');
  };

  client.on('pong', listener);
  return (): void => { client.off('pong', listener); };
};

export const attachChatterClientListeners = (client: TmiClient, handlers: Handlers): Disposer => {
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
  ];

  return (): void => { for (const dispose of disposers) dispose(); };
};
