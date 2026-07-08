import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import type { AppDatabase } from '../../../infra/db/client.js';
import { OutgoingMessagesRepository } from '../../../infra/db/repositories/outgoing-messages-repository.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { FISHING_BOT_NAME } from '../../../shared/constants/chat.js';
import type { LoggerInstance } from '../../../shared/index.js';
import { processOutgoingMessage } from '../chatter-service.js';

const logger: LoggerInstance = {
  info() {},
  warn() {},
  error() {},
};

describe('processOutgoingMessage', () => {
  let db: AppDatabase;
  let repository: OutgoingMessagesRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new OutgoingMessagesRepository(db);
  });

  afterEach(() => {
    closeInMemoryDatabase(db);
  });

  test('skips commands without sending to Twitch', async () => {
    let sayCount = 0;
    let waitCount = 0;
    const outgoingMessageId = await repository.createOutgoingMessage({
      channel: FISHING_BOT_NAME,
      skipCommandSending: true,
      message: 'р',
    });

    await processOutgoingMessage(outgoingMessageId, {
      client: {
        async say() {
          sayCount += 1;
          return [FISHING_BOT_NAME];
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
