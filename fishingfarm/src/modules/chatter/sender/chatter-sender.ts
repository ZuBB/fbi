import type { Logger } from '../../../shared/index.js';
import type {
  ClaimedSchedulerMessage,
  MessageScheduler,
} from '../../scheduler/index.js';
import type {
  ChatterConnectionController,
  SendTarget,
} from '../connection/chatter-connection-controller.js';
import { handleDeliveryError } from './delivery-error-handler.js';

const CONNECTION_CHANGED_BEFORE_TRANSMISSION_VALUE =
  'connection changed before transmission';
const RELEASED_VALUE = 'released';
const CONNECTION_CHANGED_BEFORE_ACKNOWLEDGEMENT_VALUE =
  'connection changed before acknowledgement';
const DELIVERY_UNKNOWN_VALUE = 'delivery-unknown';
const SENT_VALUE = 'sent';
const IDLE_VALUE = 'idle';
const IDLE_POLL_DELAY_MS = 250;
const MINIMUM_RETRY_DELAY_MS = 10;

type SenderResult =
  | { kind: 'idle'; nextDelayMs: number }
  | { kind: 'sent' }
  | { kind: 'released' }
  | { kind: 'delivery-unknown' }
  | { kind: 'failed' };

type Options = {
  scheduler: MessageScheduler;
  connection: ChatterConnectionController;
  logger: Logger;
  now(): number;
  setTimeout: typeof globalThis.setTimeout;
  clearTimeout: typeof globalThis.clearTimeout;
  recover(reason: string): Promise<void>;
};

const deliver = async (
  target: SendTarget,
  message: ClaimedSchedulerMessage,
  options: Options,
): Promise<SenderResult> => {
  if (!options.connection.isCurrentSendTarget(target)) {
    options.scheduler.releaseClaim(
      message,
      CONNECTION_CHANGED_BEFORE_TRANSMISSION_VALUE,
    );
    return { kind: RELEASED_VALUE };
  }

  try {
    if (!message.skipCommandSending) {
      await target.client.say(message.channel, message.message);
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
    options.scheduler.markDeliveryUnknown(
      message,
      CONNECTION_CHANGED_BEFORE_ACKNOWLEDGEMENT_VALUE,
    );
    return { kind: DELIVERY_UNKNOWN_VALUE };
  }

  options.scheduler.markSent(message);

  options.connection.markAcknowledged();
  return { kind: SENT_VALUE };
};

export class ChatterSender {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private stopped = true;
  private readonly unsubscribe: () => boolean;

  constructor(private readonly options: Options) {
    this.unsubscribe = options.scheduler.onChange((): void => this.wake());
  }

  start(): void {
    this.stopped = false;
    this.wake();
  }

  wake = (delayMs = 0): void => {
    if (this.stopped) return;
    if (this.timer) this.options.clearTimeout(this.timer);
    this.timer = this.options.setTimeout(
      (): void => {
        this.timer = null;
        void this.run();
      },
      Math.max(0, delayMs),
    );
  };

  stop(): void {
    this.stopped = true;
    if (this.timer) this.options.clearTimeout(this.timer);
    this.timer = null;
    this.unsubscribe();
  }

  private async attempt(): Promise<SenderResult> {
    const target = this.options.connection.getSendTarget();
    if (!target) return { kind: IDLE_VALUE, nextDelayMs: IDLE_POLL_DELAY_MS };
    const waitMs = this.options.scheduler.millisecondsUntilNextAttempt();
    if (waitMs > 0) return { kind: IDLE_VALUE, nextDelayMs: waitMs };
    const message = await this.options.scheduler.claimNext();
    return message
      ? deliver(target, message, this.options)
      : { kind: IDLE_VALUE, nextDelayMs: this.nextIdleDelay() };
  }

  private async run(): Promise<void> {
    if (this.stopped || this.running) return;
    this.running = true;
    let result: SenderResult | null = null;
    try {
      result = await this.attempt();
    } finally {
      this.running = false;
      const delay =
        result?.kind === 'idle'
          ? result.nextDelayMs
          : Math.max(
              MINIMUM_RETRY_DELAY_MS,
              this.options.scheduler.millisecondsUntilNextAttempt(),
            );
      this.wake(delay);
    }
  }

  private nextIdleDelay(): number {
    const timedDelay = this.options.scheduler.nextTimedDelayMs();
    return this.options.scheduler.getPauseState().length > 0
      ? IDLE_POLL_DELAY_MS
      : Math.min(timedDelay ?? IDLE_POLL_DELAY_MS, IDLE_POLL_DELAY_MS);
  }
}

export const createChatterSender = (options: Options): ChatterSender =>
  new ChatterSender(options);
