import { and, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import type { AuthCredentialRow, UpsertAuthCredentialRow } from '../schema.js';
import { authCredentials } from '../schema.js';

type CredentialLookup = {
  provider: string;
  userId: string;
  purpose: string;
};

type TokenReplacement = {
  id: number;
  previousRefreshToken: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: string;
  scopes: string;
};

const ACTIVE_STATUS = 'active';
const NEEDS_REAUTH_STATUS = 'needs_reauth';

export class AuthCredentialsRepository {
  constructor(private readonly db: AppDatabase) {}

  async findCredential({
    provider,
    userId,
    purpose,
  }: CredentialLookup): Promise<AuthCredentialRow | null> {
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

  // Stores a newly granted credential, which also clears a re-auth state.
  async upsertCredential(row: UpsertAuthCredentialRow): Promise<void> {
    await this.db
      .insert(authCredentials)
      .values({ ...row, status: ACTIVE_STATUS })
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
          status: ACTIVE_STATUS,
          last_error: null,
          updated_at: sql`CURRENT_TIMESTAMP`,
        },
      });
  }

  // Writes refreshed tokens only if the row still holds the refresh token
  // that was used, so a slower refresh never overwrites a newer grant.
  replaceTokens(replacement: TokenReplacement): boolean {
    return (
      this.db
        .update(authCredentials)
        .set({
          access_token: replacement.accessToken,
          refresh_token: replacement.refreshToken,
          expires_at: replacement.expiresAt,
          scopes: replacement.scopes,
          last_error: null,
          updated_at: sql`CURRENT_TIMESTAMP`,
        })
        .where(
          and(
            eq(authCredentials.id, replacement.id),
            eq(authCredentials.refresh_token, replacement.previousRefreshToken),
            eq(authCredentials.status, ACTIVE_STATUS),
          ),
        )
        .run().changes > 0
    );
  }

  markNeedsReauth(id: number, refreshToken: string, error: string): void {
    this.db
      .update(authCredentials)
      .set({
        status: NEEDS_REAUTH_STATUS,
        last_error: error,
        updated_at: sql`CURRENT_TIMESTAMP`,
      })
      .where(
        and(
          eq(authCredentials.id, id),
          eq(authCredentials.refresh_token, refreshToken),
        ),
      )
      .run();
  }

  markValidated(id: number, validatedAt: string): void {
    this.db
      .update(authCredentials)
      .set({ validated_at: validatedAt })
      .where(eq(authCredentials.id, id))
      .run();
  }
}
