import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { closeDatabase } from '../infra/db/index.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import {
  initializeLogging,
  runtimeConfig,
  shutdownLogging,
} from '../shared/index.js';
import { importOneTimeSchedule } from './one-time-schedule.js';

const ARGUMENTS_START_INDEX = 2;
const OPTION_SEPARATOR_VALUE = '--';

const planPathArgument = Bun.argv
  .slice(ARGUMENTS_START_INDEX)
  .find((argument): boolean => argument !== OPTION_SEPARATOR_VALUE);
if (!planPathArgument) {
  throw new Error('Usage: bun run maintenance:schedule -- <plan.json>');
}

await initializeLogging({});
const planPath = path.resolve(planPathArgument);
const planContents = await readFile(planPath, 'utf8');
const planSha256 = createHash('sha256').update(planContents).digest('hex');
const input = JSON.parse(planContents) as unknown;
console.log(`Maintenance schedule cwd: ${process.cwd()}`);
console.log(`Maintenance schedule environment: ${runtimeConfig.env}`);
console.log(`Maintenance schedule plan: ${planPath}`);
console.log(`Maintenance schedule plan SHA-256: ${planSha256}`);
console.log(`Maintenance schedule sqlite: ${runtimeConfig.sqlite.filePath}`);
console.log(
  `Maintenance schedule channel: ${runtimeConfig.chatter.channelUsername}`,
);
const db = await prepareRuntimeDatabase();

try {
  const actions = importOneTimeSchedule(db, input);
  console.log(
    `Imported and read-back verified ${actions.length} one-time actions:`,
  );
  for (const action of actions) {
    console.log(`${action.at.toISOString()}  ${action.id}  ${action.message}`);
  }
} finally {
  closeDatabase(db);
  await shutdownLogging();
}
