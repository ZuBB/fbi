import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { ensureSchema } from '../../infra/db/ensure-schema.js';
import { OutgoingMessagesRepository } from '../../infra/db/repositories/outgoing-messages-repository.js';
import type { LoggerInstance } from '../../shared/index.js';
import { processOutgoingMessage } from './chatter-service.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

describe('processOutgoingMessage', () => {
  let db: Database;
  let repository: OutgoingMessagesRepository;

  beforeEach(async () => {
    db = new Database(':memory:');
    await ensureSchema(db);
    repository = new OutgoingMessagesRepository(db);
  });

  afterEach(() => {
    db.close();
  });

  test('skips commands without sending to Twitch', async () => {
    let sayCount = 0;
    let waitCount = 0;
    const outgoingMessageId = await repository.createOutgoingMessage({
      channel: 'homkasfishingbot',
      skipCommandSending: true,
      message: 'р',
    });

    await processOutgoingMessage(outgoingMessageId, {
      client: {
        async say() {
          sayCount += 1;
          return ['homkasfishingbot'];
        },
      },
      ircConnected: false,
      isTransientIrcSendError: () => false,
      logger,
      outgoingMessagesRepository: repository,
      outgoingMessageRateLimiter: {
        async waitForTurn() {
          waitCount += 1;
        },
      },
    });

    const row = await repository.findOutgoingMessageById(outgoingMessageId);

    expect(row?.status).toBe('skipped');
    expect(sayCount).toBe(0);
    expect(waitCount).toBe(0);
  });
});
