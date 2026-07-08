import { Database } from 'bun:sqlite';
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { ensureSchema } from '../ensure-schema.js';
import { OutgoingMessagesRepository } from './outgoing-messages-repository.js';

describe('OutgoingMessagesRepository', () => {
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

  test('defaults outgoing messages to command sending enabled', async () => {
    const id = await repository.createOutgoingMessage({
      channel: 'homkasfishingbot',
      message: '!погода',
    });

    const row = await repository.findOutgoingMessageById(id);

    expect(row?.skip_command_sending).toBe(0);
    expect(row?.status).toBe('pending');
  });

  test('persists skipped command sending and marks messages skipped', async () => {
    const id = await repository.createOutgoingMessage({
      channel: 'homkasfishingbot',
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
