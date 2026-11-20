import path from 'node:path';

import {
  closeDatabase,
  SeaBossesRepository,
  type AppDatabase,
  type SeaBossHitsStatsRow,
  type SeaBossRow,
} from '../infra/db/index.js';
import { createOwnPlayerLookup } from '../modules/processor/handlers/_own-players.js';
import { backfillSeaBosses } from '../modules/sea-bosses/sea-boss-backfill.js';
import { findFrameFile } from '../modules/sea-bosses/sea-boss-frame-file.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import { SECONDS_PER_MINUTE } from '../shared/constants/time.js';
import { SeaBossOutcome, toSeaBossLabel } from '../shared/protocol/sea-boss.js';
import { formatWarsawTimestamp } from '../shared/utils/local-time.js';
import {
  parseCliArguments,
  readFlagValue,
  type CliArguments,
} from './cli-arguments.js';

const USAGE = `Usage:
  bun run sea-bosses:list [--limit 20]   recent sea bosses: HP, how long each lived, each player's hits, the stream frame
  bun run sea-bosses:backfill            fill the sea boss tables from the observations still kept`;
// `bun` and the script path come first in `process.argv`.
const FIRST_ARGUMENT_INDEX = 2;
const LIST_COMMAND = 'list';
const BACKFILL_COMMAND = 'backfill';
const LIMIT_FLAG = 'limit';
const DEFAULT_LIMIT = 20;
const UNKNOWN_VALUE = '?';
const SECONDS_PADDING = 2;
const PLAYER_PADDING = 22;
const OURS_TEXT = ' (ours)';
const NO_HITS_TEXT = '  no hits';
const NO_FRAME_TEXT = 'frame: none';
const LINE_BREAK = '\n';
const BOSS_SEPARATOR = '\n\n';

const formatSeconds = (seconds: number | null): string => {
  if (seconds === null) return UNKNOWN_VALUE;

  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = String(seconds % SECONDS_PER_MINUTE).padStart(
    SECONDS_PADDING,
    '0',
  );

  return `${minutes}:${rest}`;
};

const describePlayer = (
  stats: SeaBossHitsStatsRow,
  isOurs: (player: string) => boolean,
): string => {
  const name = `${stats.player}${isOurs(stats.player) ? OURS_TEXT : ''}`;

  return `  ${name.padEnd(PLAYER_PADDING)} ${stats.total_hits} hits, ${stats.total_damage} damage (avg ${stats.avg_damage}, min ${stats.min_damage}, max ${stats.max_damage})`;
};

const describeFrame = (boss: SeaBossRow): string => {
  const filePath = findFrameFile(
    runtimeConfig.seaBossScreenshots.directory,
    boss,
  );

  return filePath
    ? `frame: ${path.relative(process.cwd(), filePath)}`
    : NO_FRAME_TEXT;
};

const describeFight = (
  repository: SeaBossesRepository,
  boss: SeaBossRow,
  isOurs: (player: string) => boolean,
): string[] => {
  if (boss.outcome === SeaBossOutcome.Active) {
    return [`  fight on: ${repository.countHits(boss.id)} hits so far`];
  }

  const stats = repository.listStats(boss.id);

  return stats.length > 0
    ? stats.map((player) => describePlayer(player, isOurs))
    : [NO_HITS_TEXT];
};

const describeBoss = (
  repository: SeaBossesRepository,
  boss: SeaBossRow,
  isOurs: (player: string) => boolean,
): string => {
  const appearedAt = formatWarsawTimestamp(new Date(boss.appeared_at));

  return [
    `${appearedAt}  ${toSeaBossLabel(boss.kind)}  HP ${boss.hp ?? UNKNOWN_VALUE}  ${boss.outcome}, lived ${formatSeconds(boss.lived_seconds)} of a stated ${formatSeconds(boss.stated_seconds)}`,
    ...describeFight(repository, boss, isOurs),
    `  ${describeFrame(boss)}`,
  ].join(LINE_BREAK);
};

const listBosses = (db: AppDatabase, args: CliArguments): void => {
  const limit = Number(readFlagValue(args, LIMIT_FLAG) ?? DEFAULT_LIMIT);
  const repository = new SeaBossesRepository(db);
  const bosses = repository.listRecent(
    Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_LIMIT,
  );

  if (bosses.length === 0) {
    console.log(
      'No sea bosses yet; bun run sea-bosses:backfill reads the observations still kept.',
    );
    return;
  }

  const findOwnPlayer = createOwnPlayerLookup(db);
  const isOurs = (player: string): boolean => findOwnPlayer(player) !== null;

  console.log(
    bosses
      .map((boss) => describeBoss(repository, boss, isOurs))
      .join(BOSS_SEPARATOR),
  );
};

const backfill = (db: AppDatabase): void => {
  const replayed = backfillSeaBosses({ db });
  const stored = new SeaBossesRepository(db).listRecent(
    Number.MAX_SAFE_INTEGER,
  );
  console.log(
    `Replayed ${replayed} sea boss observations; ${stored.length} sea bosses stored.`,
  );
};

const run = async (
  command: string | undefined,
  args: CliArguments,
): Promise<void> => {
  const db = await prepareRuntimeDatabase();
  try {
    if (command === LIST_COMMAND) listBosses(db, args);
    else if (command === BACKFILL_COMMAND) backfill(db);
    else console.log(USAGE);
  } finally {
    closeDatabase(db);
  }
};

const [command, ...rest] = process.argv.slice(FIRST_ARGUMENT_INDEX);

run(command, parseCliArguments(rest)).catch((error: unknown): never => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
