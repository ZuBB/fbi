import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler } from './_handler.interface.js';

export type HandlerDiscard = {
  event: MessageEventEnvelope;
  handlerName: string;
};

export type HandlersDispatcherHooks = {
  onReceived?: () => void;
  onDiscarded?: (discard: HandlerDiscard) => Promise<void> | void;
  onCompleted?: () => void;
};

type HandlersDispatcherOptions = {
  handlers: MessageHandler[];
  hooks?: HandlersDispatcherHooks;
};

export class HandlersDispatcher {
  constructor(private readonly options: HandlersDispatcherOptions) {}

  async process(data: MessageEventEnvelope): Promise<void> {
    this.options.hooks?.onReceived?.();

    let current: MessageEventEnvelope | null = data;

    for (const handler of this.options.handlers) {
      const input = current;
      current = await handler.handle(current);

      if (!current) {
        await this.options.hooks?.onDiscarded?.({
          event: input,
          handlerName: handler.name,
        });
        return;
      }
    }

    this.options.hooks?.onCompleted?.();
  }
}
