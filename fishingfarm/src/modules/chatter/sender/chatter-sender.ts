import type { BuffsRepository } from '../../../infra/db/index.js';
import type { LoggerInstance } from '../../../shared/index.js';
import type { ClaimedSchedulerMessage, MessageScheduler } from '../../scheduler/index.js';
import type { ChatterConnectionController, SendTarget } from '../connection/chatter-connection-controller.js';
import { handleDeliveryError } from './delivery-error-handler.js';

type SenderResult =
  | { kind: 'idle'; nextDelayMs: number }
  | { kind: 'sent' }
  | { kind: 'released' }
  | { kind: 'delivery-unknown' }
  | { kind: 'failed' };

type Options = {
  scheduler: MessageScheduler;
  connection: ChatterConnectionController;
  buffsRepository: BuffsRepository;
  logger: LoggerInstance;
  auditLogger: LoggerInstance;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  recover(reason: string): Promise<void>;
};

const outgoingMetadata = (
  message: ClaimedSchedulerMessage,
  generation: number,
): Record<string, unknown> => ({
  direction: 'outgoing', channel: message.channel, messageId: message.id,
  text: message.message, generation,
});

const deliver = async (
  target: SendTarget,
  message: ClaimedSchedulerMessage,
  options: Options,
): Promise<SenderResult> => {
  if (!options.connection.isCurrentSendTarget(target)) {
    options.scheduler.releaseClaim(message, 'connection changed before transmission');
    return { kind: 'released' };
  }

  try {
    if (!message.skipCommandSending) {
      options.auditLogger.info({
        ...outgoingMetadata(message, target.generation), stage: 'attempted', deliveryStatus: 'attempted',
      }, 'Outgoing chat message attempted');
      await target.client.say(message.channel, message.message);
    } else {
      options.auditLogger.info({
        ...outgoingMetadata(message, target.generation), stage: 'skipped', deliveryStatus: 'skipped',
      }, 'Outgoing chat message skipped');
    }
    return acknowledge(target, message, options);
  } catch (error) {
    return { kind: handleDeliveryError(error, message, target, options) };
  }
};

const acknowledge = (
  target: SendTarget,
  message: ClaimedSchedulerMessage,
  options: Options,
): SenderResult => {
  if (!options.connection.isCurrentSendTarget(target)) {
    options.scheduler.markDeliveryUnknown(message, 'connection changed before acknowledgement');
    return { kind: 'delivery-unknown' };
  }

  options.scheduler.markSent(message);

  if (message.message.trim().replace(/^!/, '').toLowerCase() === 'повернутись') {
    options.buffsRepository.endLocation(new Date(options.now()).toISOString());
  }

  options.auditLogger.info({
    ...outgoingMetadata(message, target.generation), stage: 'acknowledged', deliveryStatus: 'acknowledged',
  }, 'Outgoing chat message acknowledged');

  options.connection.markAcknowledged();
  return { kind: 'sent' };
};

export class ChatterSender {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private stopped = true;
  private readonly unsubscribe: () => boolean;

  constructor(private readonly options: Options) {
    this.unsubscribe = options.scheduler.onChange((): void => this.wake());
  }

  start(): void { this.stopped = false; this.wake(); }

  wake = (delayMs = 0): void => {
    if (this.stopped) return;
    if (this.timer) this.options.clearTimeout(this.timer);
    this.timer = this.options.setTimeout((): void => {
      this.timer = null;
      void this.run();
    }, Math.max(0, delayMs));
  };

  stop(): void {
    this.stopped = true;
    if (this.timer) this.options.clearTimeout(this.timer);
    this.timer = null;
    this.unsubscribe();
  }

  private async attempt(): Promise<SenderResult> {
    const target = this.options.connection.getSendTarget();
    if (!target) return { kind: 'idle', nextDelayMs: 250 };
    const waitMs = this.options.scheduler.millisecondsUntilNextAttempt();
    if (waitMs > 0) return { kind: 'idle', nextDelayMs: waitMs };
    const message = await this.options.scheduler.claimNext();
    return message
      ? deliver(target, message, this.options)
      : { kind: 'idle', nextDelayMs: this.nextIdleDelay() };
  }

  private async run(): Promise<void> {
    if (this.stopped || this.running) return;
    this.running = true;
    let result: SenderResult | null = null;
    try {
      result = await this.attempt();
    } finally {
      this.running = false;
      const delay = result?.kind === 'idle' ? result.nextDelayMs
        : Math.max(10, this.options.scheduler.millisecondsUntilNextAttempt());
      this.wake(delay);
    }
  }

  private nextIdleDelay(): number {
    const timedDelay = this.options.scheduler.nextTimedDelayMs();
    return this.options.scheduler.getPauseState().length > 0
      ? 250
      : Math.min(timedDelay ?? 250, 250);
  }
}

export const createChatterSender = (options: Options): ChatterSender => new ChatterSender(options);
