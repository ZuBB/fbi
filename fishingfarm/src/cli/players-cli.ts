import {
  AuthClientsRepository,
  AuthCredentialsRepository,
  closeDatabase,
  PlayersRepository,
  type AppDatabase,
  type Player,
} from '../infra/db/index.js';
import { CHAT_SCOPES } from '../modules/token-manager/token-manager.constants.js';
import type { DevicePrompt } from '../modules/token-manager/token-manager.types.js';
import { authorizeWithDeviceCode } from '../modules/token-manager/twitch-device-authorization.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import {
  MILLISECONDS_PER_SECOND,
  SECONDS_PER_MINUTE,
} from '../shared/constants/time.js';
import { normalizeLogin, toPlayerId } from '../shared/utils/twitch-login.js';
import { parseCliArguments, type CliArguments } from './cli-arguments.js';

const USAGE = `Usage:
  bun run players:add @login [--main]   authorize an account; re-authorizes an existing player
  bun run players:list                  list players and their credential state
  bun run players:enable @login
  bun run players:disable @login`;
const MAIN_FLAG = 'main';
// `bun` and the script path come first in `process.argv`.
const FIRST_ARGUMENT_INDEX = 2;
const ADD_COMMAND = 'add';
const LIST_COMMAND = 'list';
const ENABLE_COMMAND = 'enable';
const DISABLE_COMMAND = 'disable';
const NO_CREDENTIAL_VALUE = 'no credential';
const MAIN_LABEL = ' (main)';
const DISABLED_LABEL = ' disabled';

const { provider, purpose } = runtimeConfig.tokenManager;

const printPrompt = (prompt: DevicePrompt): void => {
  const minutes = Math.round(prompt.expiresInSeconds / SECONDS_PER_MINUTE);
  console.log(`\n  ${prompt.verificationUri}\n  code: ${prompt.userCode}`);
  console.log(
    `\nWaiting for confirmation (the code is valid ${minutes} min)...`,
  );
};

const requireLogin = (args: CliArguments): string => {
  const [login] = args.positional;
  if (!login) throw new Error(`A player login is required.\n${USAGE}`);
  return normalizeLogin(login);
};

const addPlayer = async (
  db: AppDatabase,
  args: CliArguments,
): Promise<void> => {
  const login = requireLogin(args);
  const client = new AuthClientsRepository(db).find(provider);
  if (!client) {
    throw new Error(
      'Twitch app credentials are missing; run bun run twitch:app first',
    );
  }
  console.log(
    `Open this link in a browser logged in as @${login} and confirm:`,
  );
  const account = await authorizeWithDeviceCode({
    client,
    scopes: CHAT_SCOPES,
    onPrompt: printPrompt,
  });
  if (account.login !== login) {
    throw new Error(
      `Twitch authorized @${account.login}, not @${login}; nothing was stored`,
    );
  }
  const player = new PlayersRepository(db).ensure({
    login: account.login,
    twitchUserId: account.userId,
    isMain: args.flags.has(MAIN_FLAG),
  });
  await new AuthCredentialsRepository(db).upsertCredential({
    provider,
    purpose,
    username: account.login,
    user_id: account.userId,
    access_token: account.accessToken,
    refresh_token: account.refreshToken,
    expires_at: new Date(
      Date.now() + account.expiresInSeconds * MILLISECONDS_PER_SECOND,
    ).toISOString(),
    scopes: JSON.stringify(account.scopes),
  });
  console.log(`Stored ${player.id}${player.isMain ? MAIN_LABEL : ''}.`);
  console.log(
    'A running twitch runtime reconnects re-authorized players within a minute; restart it to connect a new one.',
  );
};

const describePlayer = async (
  db: AppDatabase,
  player: Player,
): Promise<string> => {
  const credential = await new AuthCredentialsRepository(db).findCredential({
    provider,
    purpose,
    userId: player.twitchUserId,
  });
  const state = credential
    ? `${credential.status}${credential.last_error ? ` (${credential.last_error})` : ''}`
    : NO_CREDENTIAL_VALUE;
  const flags = `${player.isMain ? MAIN_LABEL : ''}${player.enabled ? '' : DISABLED_LABEL}`;
  return `${player.id}${flags}: ${state}`;
};

const listPlayers = async (db: AppDatabase): Promise<void> => {
  const players = new PlayersRepository(db).list();
  if (players.length === 0) {
    console.log(
      'No players yet; add one with bun run players:add @login --main',
    );
    return;
  }
  for (const player of players) console.log(await describePlayer(db, player));
};

const setEnabled = (
  db: AppDatabase,
  args: CliArguments,
  enabled: boolean,
): void => {
  const repository = new PlayersRepository(db);
  const player = repository.findById(toPlayerId(requireLogin(args)));
  if (!player) throw new Error('No such player; see bun run players:list');
  if (!enabled && player.isMain) {
    throw new Error(
      `${player.id} is the main player, whose connection reads chat; make another player main first`,
    );
  }
  repository.setEnabled(player.id, enabled);
  console.log(
    `${player.id} ${enabled ? 'enabled' : 'disabled'}; restart both runtimes to apply.`,
  );
};

const run = async (
  command: string | undefined,
  args: CliArguments,
): Promise<void> => {
  const db = await prepareRuntimeDatabase();
  try {
    if (command === ADD_COMMAND) await addPlayer(db, args);
    else if (command === LIST_COMMAND) await listPlayers(db);
    else if (command === ENABLE_COMMAND) setEnabled(db, args, true);
    else if (command === DISABLE_COMMAND) setEnabled(db, args, false);
    else console.log(USAGE);
  } finally {
    closeDatabase(db);
  }
};

const [command, ...rest] = process.argv.slice(FIRST_ARGUMENT_INDEX);

run(command, parseCliArguments(rest, new Set([MAIN_FLAG]))).catch(
  (error: unknown): never => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  },
);
