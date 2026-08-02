import { Database } from 'bun:sqlite';
import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';

import { runtimeConfig } from '../src/shared/config/runtime.js';
import { formatLocalTimestamp } from '../src/shared/utils/local-time.js';

type LegacyChatRow = {
  id: number;
  message_id: string | null;
  occured_at: string;
  message_type: string | null;
  author: string;
  addressee: string | null;
  message: string;
};

const tableExists = (db: Database): boolean =>
  db
    .query<{ found: number }, []>(`
  SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = 'chat_messages'
`)
    .get() !== null;

const main = (): void => {
  mkdirSync(runtimeConfig.logs.dir, { recursive: true });
  const suffix = formatLocalTimestamp().replaceAll(':', '-');
  const outputPath = path.join(
    runtimeConfig.logs.dir,
    `chat-messages-export-${suffix}.jsonl`,
  );
  const temporaryPath = `${outputPath}.tmp`;
  if (existsSync(outputPath) || existsSync(temporaryPath)) {
    throw new Error(`Refusing to overwrite an existing export: ${outputPath}`);
  }

  const db = new Database(runtimeConfig.sqlite.filePath, { readonly: true });
  let fileDescriptor: number | null = null;
  try {
    if (!tableExists(db))
      throw new Error(
        'chat_messages does not exist; export must run before its drop migration',
      );
    const rows = db
      .query<LegacyChatRow, []>('SELECT * FROM chat_messages ORDER BY id')
      .all();
    const expectedCount =
      db
        .query<{ count: number }, []>(
          'SELECT count(*) AS count FROM chat_messages',
        )
        .get()?.count ?? 0;
    fileDescriptor = openSync(temporaryPath, 'wx');
    for (const row of rows) {
      const record = {
        time: row.occured_at,
        level: 'INFO',
        scope: 'chat-audit',
        source: 'chat_messages_export',
        legacyDatabaseId: row.id,
        direction: 'incoming',
        stage: 'legacy_persisted',
        messageId: row.message_id,
        author: row.author,
        addressee: row.addressee,
        messageType: row.message_type,
        text: row.message,
      };
      writeSync(fileDescriptor, `${JSON.stringify(record)}\n`);
    }
    if (rows.length !== expectedCount) {
      throw new Error(
        `Export count mismatch: wrote ${rows.length}, expected ${expectedCount}`,
      );
    }
    fsyncSync(fileDescriptor);
    closeSync(fileDescriptor);
    fileDescriptor = null;
    renameSync(temporaryPath, outputPath);
    process.stdout.write(
      `Exported ${rows.length} chat messages to ${outputPath}\n`,
    );
  } catch (error) {
    if (fileDescriptor !== null) closeSync(fileDescriptor);
    if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
    throw error;
  } finally {
    db.close();
  }
};

try {
  main();
} catch (error) {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exit(1);
}
