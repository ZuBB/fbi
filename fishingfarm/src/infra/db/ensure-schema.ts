import type { Kysely } from 'kysely';

import type { DatabaseSchema } from './schema.js';

export async function ensureSchema(db: Kysely<DatabaseSchema>) {
  await db.schema
    .createTable('chat_messages')
    .ifNotExists()
    .addColumn('id', 'integer', (column) => column.primaryKey().autoIncrement())
    .addColumn('occured_at', 'text', (column) => column.notNull())
    .addColumn('node_html', 'text', (column) => column.notNull())
    .addColumn('received_at', 'text', (column) => column.notNull())
    .addColumn('parse_status', 'text', (column) => column.notNull().defaultTo('pending'))
    .addColumn('parsed_author', 'text')
    .addColumn('parsed_text', 'text')
    .addColumn('analysis_summary', 'text')
    .addColumn('analysis_payload', 'text')
    .addColumn('created_at', 'text', (column) => column.notNull())
    .addColumn('updated_at', 'text', (column) => column.notNull())
    .execute();
}
