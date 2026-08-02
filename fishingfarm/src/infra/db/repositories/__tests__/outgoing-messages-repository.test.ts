import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { FISHING_BOT_NAME } from '../../../../shared/constants/chat.js';
import type { AppDatabase } from '../../client.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../test-utils.js';
import { OutgoingMessagesRepository } from '../outgoing-messages-repository.js';

describe('OutgoingMessagesRepository', () => {
  let db: AppDatabase;
  let repository: OutgoingMessagesRepository;

  beforeEach(() => {
    db = createInMemoryDatabase();
    repository = new OutgoingMessagesRepository(db);
  });

  afterEach(() => {
    closeInMemoryDatabase(db);
  });

  test('defaults outgoing messages to command sending enabled', async () => {
    const id = await repository.createOutgoingMessage({
      channel: FISHING_BOT_NAME,
      message: '!погода',
    });

    const row = await repository.findOutgoingMessageById(id);

    expect(row?.skip_command_sending).toBe(0);
    expect(row?.status).toBe('pending');
  });

  test('persists skipped command sending and marks messages skipped', async () => {
    const id = await repository.createOutgoingMessage({
      channel: FISHING_BOT_NAME,
      skipCommandSending: true,
      message: 'р',
    });

    await repository.markSkipped(id);

    const row = await repository.findOutgoingMessageById(id);

    expect(row?.skip_command_sending).toBe(1);
    expect(row?.status).toBe('skipped');
    expect(await repository.findMessagesByStatus('skipped')).toHaveLength(1);
  });
});
