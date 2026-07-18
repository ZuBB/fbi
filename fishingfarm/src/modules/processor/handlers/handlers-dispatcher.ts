import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler } from './_handler.interface.js';

type HandlersDispatcherOptions = {
  handlers: MessageHandler[];
};

export class HandlersDispatcher {
  constructor(private readonly options: HandlersDispatcherOptions) {}

  async process(data: MessageEventEnvelope): Promise<void> {
    let current: MessageEventEnvelope | null = data;

    for (const handler of this.options.handlers) {
      current = await handler.handle(current);

      if (!current) {
        return;
      }
    }
  }
}
