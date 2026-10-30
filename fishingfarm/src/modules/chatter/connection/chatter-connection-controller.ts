import type { Logger } from '../../../shared/index.js';
import type { ChatterConnectionState, TmiClient } from '../chatter-types.js';

const DISCONNECTED_VALUE = 'disconnected';
const READY_VALUE = 'ready';
const DEGRADED_VALUE = 'degraded';
const STOPPING_VALUE = 'stopping';

export type SendTarget = { client: TmiClient; generation: number };
export type ConnectionSnapshot = {
  state: ChatterConnectionState;
  generation: number;
  joinedExpectedChannel: boolean;
  lastInboundAt: number | null;
  lastPongAt: number | null;
  consecutiveAcknowledgementFailures: number;
};

export class ChatterConnectionController {
  private client: TmiClient | null = null;
  private state: ChatterConnectionState = DISCONNECTED_VALUE;
  private generation = 0;
  private joined = false;
  private lastInboundAt: number | null = null;
  private lastPongAt: number | null = null;
  private acknowledgementFailures = 0;
  private stopping = false;
  private suspended = false;
  private stateChangedAt: number;
  private recoveryStartedAt: number | null = null;
  private recoveryReason: string | null = null;

  constructor(
    private readonly now: () => number,
    private readonly logger: Logger,
  ) {
    this.stateChangedAt = now();
  }

  transition(next: ChatterConnectionState): void {
    if (this.state === next) return;
    const previous = this.state;
    const changedAt = this.now();
    this.state = next;
    this.logger.debug('Twitch IRC application state changed', {
      previous,
      current: next,
      previousDurationMs: Math.max(0, changedAt - this.stateChangedAt),
      generation: this.generation,
      transportState: this.client?.connectionStatus.state,
      recoveryStartedAt: this.recoveryStartedAt,
      recoveryReason: this.recoveryReason,
    });
    this.stateChangedAt = changedAt;
  }

  isStopping(): boolean {
    return this.stopping;
  }
  // Stopped for good, or suspended until the credential is usable again;
  // recovery must not create clients in either case.
  isHalted(): boolean {
    return this.stopping || this.suspended;
  }
  isSuspended(): boolean {
    return this.suspended;
  }
  isActive(client: TmiClient): boolean {
    return this.client === client && !this.stopping;
  }
  isReady(): boolean {
    return this.state === READY_VALUE && this.joined;
  }
  // A missed confirmation is usually Twitch dropping one message, not a dead
  // link, so a degraded connection keeps sending; repeated timeouts or a
  // stale keepalive still restart it.
  canSend(): boolean {
    return (
      (this.state === READY_VALUE || this.state === DEGRADED_VALUE) &&
      this.joined
    );
  }
  getClient(): TmiClient | null {
    return this.client;
  }
  setClient(client: TmiClient | null): void {
    this.client = client;
  }
  setGeneration(generation: number): void {
    this.generation = generation;
  }
  markNotJoined(): void {
    this.joined = false;
  }
  markInbound(): void {
    this.lastInboundAt = this.now();
  }
  markAcknowledged(): void {
    this.acknowledgementFailures = 0;
  }
  markAcknowledgementFailure(): number {
    return ++this.acknowledgementFailures;
  }

  getSnapshot(): ConnectionSnapshot {
    return {
      state: this.state,
      generation: this.generation,
      joinedExpectedChannel: this.joined,
      lastInboundAt: this.lastInboundAt,
      lastPongAt: this.lastPongAt,
      consecutiveAcknowledgementFailures: this.acknowledgementFailures,
    };
  }

  getSendTarget(): SendTarget | null {
    return this.client && this.canSend()
      ? {
          client: this.client,
          generation: this.client.connectionStatus.generation,
        }
      : null;
  }

  isCurrentSendTarget(target: SendTarget): boolean {
    return (
      target.client === this.client &&
      target.client.connectionStatus.generation === target.generation &&
      this.canSend()
    );
  }

  markJoined(client: TmiClient): void {
    this.joined = true;
    this.generation = client.connectionStatus.generation;
    this.recoveryStartedAt = null;
    this.recoveryReason = null;
    this.transition(READY_VALUE);
  }

  markPong(): void {
    this.lastPongAt = this.now();
    if (this.state !== DEGRADED_VALUE || !this.joined) return;
    this.acknowledgementFailures = 0;
    this.transition(READY_VALUE);
  }

  setRecovery(reason: string): void {
    this.recoveryStartedAt = this.now();
    this.recoveryReason = reason;
  }

  stop(): void {
    this.stopping = true;
    this.transition(STOPPING_VALUE);
  }

  suspend(): void {
    this.suspended = true;
    this.joined = false;
    this.transition(DISCONNECTED_VALUE);
  }

  resume(): void {
    this.suspended = false;
  }
}

export const createChatterConnectionController = (options: {
  now(): number;
  logger: Logger;
}): ChatterConnectionController =>
  new ChatterConnectionController((): number => options.now(), options.logger);
