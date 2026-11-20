import {
  closeDatabase,
  SeaBossesRepository,
  SeaBossScreenshotsRepository,
  type AppDatabase,
  type SeaBossRow,
  type SeaBossScreenshotRow,
} from '../infra/db/index.js';
import { backfillSeaBosses } from '../modules/sea-bosses/sea-boss-backfill.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../shared/constants/time.js';
import {
  CAPTURED_SCREENSHOT,
  DEFEATED_OUTCOME,
  FLED_OUTCOME,
} from '../shared/protocol/sea-boss.js';
import { formatWarsawTimestamp } from '../shared/utils/local-time.js';
import {
  parseCliArguments,
  readFlagValue,
  type CliArguments,
} from './cli-arguments.js';

const USAGE = `Usage:
  bun run sea-bosses:list [--limit 20]   recent sea bosses: chat's numbers, the fight, the stream frame
  bun run sea-bosses:backfill            fill the sea boss tables from the observations still kept`;
// `bun` and the script path come first in `process.argv`.
const FIRST_ARGUMENT_INDEX = 2;
const LIST_COMMAND = 'list';
const BACKFILL_COMMAND = 'backfill';
const LIMIT_FLAG = 'limit';
const DEFAULT_LIMIT = 20;
const UNKNOWN_VALUE = '?';
const SECONDS_PADDING = 2;
const NO_END_TEXT = 'no end seen';
const NO_FRAME_TEXT = 'frame: none';
const LINE_BREAK = '\n';
const BOSS_SEPARATOR = '\n\n';

const formatDuration = (from: string, to: string | null): string => {
  if (!to) return UNKNOWN_VALUE;

  const seconds = Math.round(
    (Date.parse(to) - Date.parse(from)) / MILLISECONDS_PER_SECOND,
  );
  const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
  const rest = String(seconds % SECONDS_PER_MINUTE).padStart(
    SECONDS_PADDING,
    '0',
  );

  return `${minutes}:${rest}`;
};

const describeHealth = (boss: SeaBossRow): string => {
  const announced = `announced HP ${boss.announced_hp ?? UNKNOWN_VALUE}, ${boss.announced_minutes ?? UNKNOWN_VALUE} min`;

  if (boss.observed_hp === null) return `${announced} | no hits seen`;

  const verdict = boss.observed_hp === boss.announced_hp ? 'same' : 'DIFFERENT';
  return `${announced} | hits show HP ${boss.observed_hp} (${verdict})`;
};

const describeResult = (boss: SeaBossRow): string => {
  if (boss.outcome === DEFEATED_OUTCOME) {
    return `${boss.participants ?? UNKNOWN_VALUE} got ${boss.reward_each ?? UNKNOWN_VALUE}💰 each`;
  }
  if (boss.outcome === FLED_OUTCOME) {
    const rewarded = boss.rewarded_fighters
      ? `, ${boss.rewarded_fighters} paid (${boss.min_hits_for_reward ?? UNKNOWN_VALUE}+ hits)`
      : '';
    const fined = boss.penalized_idlers
      ? `, ${boss.penalized_idlers} fined -${boss.idler_penalty ?? UNKNOWN_VALUE}💰`
      : '';
    return `${boss.damage_percent ?? UNKNOWN_VALUE}% damage${rewarded}${fined}`;
  }
  return NO_END_TEXT;
};

const describeScreenshot = (
  boss: SeaBossRow,
  screenshot: SeaBossScreenshotRow | undefined,
): string => {
  if (!screenshot) return NO_FRAME_TEXT;
  if (screenshot.status !== CAPTURED_SCREENSHOT) {
    return `frame: ${screenshot.status}${screenshot.error ? ` (${screenshot.error})` : ''}`;
  }

  const after = screenshot.captured_at
    ? (
        (Date.parse(screenshot.captured_at) - Date.parse(boss.appeared_at)) /
        MILLISECONDS_PER_SECOND
      ).toFixed(1)
    : UNKNOWN_VALUE;
  const size =
    screenshot.width && screenshot.height
      ? `${screenshot.width}×${screenshot.height}, `
      : '';
  return `frame: ${after} s after, ${size}${screenshot.file_path ?? UNKNOWN_VALUE}`;
};

const describeBoss = (
  repository: SeaBossesRepository,
  boss: SeaBossRow,
  screenshot: SeaBossScreenshotRow | undefined,
): string => {
  const fighters = repository.listFighters(boss.id);
  const ours = fighters.filter((fighter) => fighter.playerId !== null);
  const hits = fighters.reduce((total, fighter) => total + fighter.hits, 0);
  const damage = fighters.reduce((total, fighter) => total + fighter.damage, 0);
  const ourDamage = ours.reduce((total, fighter) => total + fighter.damage, 0);
  const appearedAt = formatWarsawTimestamp(new Date(boss.appeared_at));

  return [
    `${appearedAt}  ${boss.marker ?? ''} ${boss.name}  ${boss.outcome} after ${formatDuration(boss.appeared_at, boss.ended_at)}`,
    `  ${describeHealth(boss)}`,
    `  ${fighters.length} hit it ${hits} times for ${damage} | ours: ${ours.length} for ${ourDamage} | ${describeResult(boss)}`,
    `  ${describeScreenshot(boss, screenshot)}`,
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

  const screenshots = new Map(
    new SeaBossScreenshotsRepository(db)
      .listBySeaBossIds(bosses.map((boss) => boss.id))
      .map((row) => [row.sea_boss_id, row]),
  );
  console.log(
    bosses
      .map((boss) => describeBoss(repository, boss, screenshots.get(boss.id)))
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
