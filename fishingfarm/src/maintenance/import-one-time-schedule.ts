import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { closeDatabase } from '../infra/db/index.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import { initializeLogging, shutdownLogging } from '../shared/index.js';
import { importOneTimeSchedule } from './one-time-schedule.js';

const ARGUMENTS_START_INDEX = 2;
const OPTION_SEPARATOR_VALUE = '--';

const planPathArgument = Bun.argv.slice(ARGUMENTS_START_INDEX)
  .find((argument): boolean => argument !== OPTION_SEPARATOR_VALUE);
if (!planPathArgument) {
  throw new Error('Usage: bun run maintenance:schedule -- <plan.json>');
}

await initializeLogging({});
const planPath = path.resolve(planPathArgument);
const input = JSON.parse(await readFile(planPath, 'utf8')) as unknown;
const db = await prepareRuntimeDatabase();

try {
  const actions = importOneTimeSchedule(db, input);
  console.log(`Imported ${actions.length} one-time actions from ${planPath}:`);
  for (const action of actions) {
    console.log(`${action.at.toISOString()}  ${action.id}  ${action.message}`);
  }
} finally {
  closeDatabase(db);
  await shutdownLogging();
}
