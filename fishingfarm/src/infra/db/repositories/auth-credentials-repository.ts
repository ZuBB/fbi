import { and, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import type {
  AuthCredentialRow,
  UpsertAuthCredentialRow,
} from '../schema.js';
import { authCredentials } from '../schema.js';

type CredentialLookup = {
  provider: string;
  userId: string;
  purpose: string;
};

export class AuthCredentialsRepository {
  constructor(private readonly db: AppDatabase) {}

  async findCredential({ provider, userId, purpose }: CredentialLookup) {
    const [row] = await this.db
      .select()
      .from(authCredentials)
      .where(
        and(
          eq(authCredentials.provider, provider),
          eq(authCredentials.user_id, userId),
          eq(authCredentials.purpose, purpose),
        ),
      )
      .limit(1);

    return row ?? null;
  }

  async upsertCredential(row: UpsertAuthCredentialRow) {
    await this.db
      .insert(authCredentials)
      .values(row)
      .onConflictDoUpdate({
        target: [
          authCredentials.provider,
          authCredentials.user_id,
          authCredentials.purpose,
        ],
        set: {
          username: sql`excluded.username`,
          access_token: sql`excluded.access_token`,
          refresh_token: sql`excluded.refresh_token`,
          expires_at: sql`excluded.expires_at`,
          scopes: sql`excluded.scopes`,
          updated_at: sql`CURRENT_TIMESTAMP`,
        },
      });
  }
}
