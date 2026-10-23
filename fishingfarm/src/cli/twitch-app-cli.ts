import { AuthClientsRepository, closeDatabase } from '../infra/db/index.js';
import { TWITCH_TOKEN_URL } from '../modules/token-manager/token-manager.constants.js';
import { prepareRuntimeDatabase } from '../runtime/lifecycle.js';
import { runtimeConfig } from '../shared/config/runtime.js';
import { parseCliArguments, readFlagValue } from './cli-arguments.js';

const CLIENT_ID_FLAG = 'client-id';
const CLIENT_SECRET_FLAG = 'client-secret';
// Local so the fetch lint rule can see the method.
const POST_METHOD = 'POST';
const CLIENT_CREDENTIALS_GRANT = 'client_credentials';
// `bun` and the script path come first in `process.argv`.
const FIRST_ARGUMENT_INDEX = 2;

const ask = (question: string): string => {
  const answer = prompt(question)?.trim();
  if (!answer) throw new Error(`${question} is required`);
  return answer;
};

// An app access token request proves the pair works before it is stored.
const verifyClient = async (
  clientId: string,
  clientSecret: string,
): Promise<void> => {
  const response = await fetch(TWITCH_TOKEN_URL, {
    method: POST_METHOD,
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: CLIENT_CREDENTIALS_GRANT,
    }),
  });
  if (!response.ok) {
    throw new Error(
      `Twitch rejected the app credentials: HTTP ${response.status} ${await response.text()}`,
    );
  }
};

// Stores the Twitch application's client ID and secret. Values come from
// --client-id/--client-secret, then TWITCH_CLIENT_ID/TWITCH_CLIENT_SECRET,
// then a prompt.
const run = async (): Promise<void> => {
  const args = parseCliArguments(process.argv.slice(FIRST_ARGUMENT_INDEX));
  const clientId =
    readFlagValue(args, CLIENT_ID_FLAG) ||
    process.env.TWITCH_CLIENT_ID?.trim() ||
    ask('Twitch client ID');
  const clientSecret =
    readFlagValue(args, CLIENT_SECRET_FLAG) ||
    process.env.TWITCH_CLIENT_SECRET?.trim() ||
    ask('Twitch client secret');
  await verifyClient(clientId, clientSecret);
  const db = await prepareRuntimeDatabase();
  try {
    new AuthClientsRepository(db).save(runtimeConfig.tokenManager.provider, {
      clientId,
      clientSecret,
    });
  } finally {
    closeDatabase(db);
  }
  console.log(
    'Stored the Twitch app credentials; TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET can be removed from env files.',
  );
};

run().catch((error: unknown): never => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
