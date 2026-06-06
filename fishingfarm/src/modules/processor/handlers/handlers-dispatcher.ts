import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler } from './_handler.interface.js';

export type HandlersDispatcherHooks = {
  onReceived?: () => void;
  onDiscarded?: () => void;
  onCompleted?: () => void;
};

type HandlersDispatcherOptions = {
  handlers: MessageHandler[];
  hooks?: HandlersDispatcherHooks;
};

export class HandlersDispatcher {
  constructor(private readonly options: HandlersDispatcherOptions) {}

  async process(data: MessageEventEnvelope) {
    this.options.hooks?.onReceived?.();

    let current: MessageEventEnvelope | null = data;

    for (const handler of this.options.handlers) {
      current = await handler.handle(current);

      if (!current) {
        this.options.hooks?.onDiscarded?.();
        return;
      }
    }

    this.options.hooks?.onCompleted?.();
  }
}
