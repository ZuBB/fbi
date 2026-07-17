import { describe, expect, test } from 'bun:test';

import type { ControlEvent } from '../../../shared/protocol/control.js';
import type { LoggerInstance } from '../../../shared/services/logger.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { ControlEngine } from '../control-engine.js';
import { createControlMessageHandler } from '../control-service.js';

const logger: LoggerInstance = { info() {}, warn() {}, error() {} };

describe('control message handler', () => {
  test('queues a trimmed manual command and acknowledges it', () => {
    const queued: string[] = [];
    const sent: ControlEvent[] = [];
    const scheduler = {
      urgent: { prependMessageToHead: (message: string): string => { queued.push(message); return '1'; } },
    } as MessageScheduler;
    const handle = createControlMessageHandler({
      broadcast() {}, engine: new ControlEngine(), logger, scheduler,
    });
    handle({ send: (event): void => { sent.push(event); } }, {
      type: 'chat.command', command: '  !fish  ',
    });
    expect(queued).toEqual(['!fish']);
    expect(sent[0]).toEqual(expect.objectContaining({ level: 'info' }));
  });

  test('rejects an empty manual command', () => {
    const sent: ControlEvent[] = [];
    const scheduler = {
      urgent: { prependMessageToHead: (): never => { throw new Error('must not queue'); } },
    } as unknown as MessageScheduler;
    const handle = createControlMessageHandler({
      broadcast() {}, engine: new ControlEngine(), logger, scheduler,
    });
    handle({ send: (event): void => { sent.push(event); } }, {
      type: 'chat.command', command: '   ',
    });
    expect(sent[0]).toEqual(expect.objectContaining({ level: 'warn' }));
  });
});
