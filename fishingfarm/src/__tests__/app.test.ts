import { describe, expect, test } from 'bun:test';

import { createShutdown } from '../runtime/lifecycle.js';

describe('runtime shutdown', () => {
  test('stops services in reverse order and exits once', async () => {
    const events: string[] = [];
    const shutdown = createShutdown({
      close: (): void => { events.push('close'); },
      exit: (code): void => { events.push(`exit:${code}`); },
      services: [
        { name: 'first', service: {
          async start(): Promise<void> {},
          async stop(): Promise<void> { events.push('first'); },
        } },
        { name: 'second', service: {
          async start(): Promise<void> {},
          async stop(): Promise<void> { events.push('second'); },
        } },
      ],
    });
    await shutdown('test', 4);
    await shutdown('again', 5);
    expect(events).toEqual(['second', 'first', 'close', 'exit:4']);
  });
});
