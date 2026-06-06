import type { Database } from 'bun:sqlite';

import type {
  AuthCredentialRow,
  UpsertAuthCredentialRow,
} from '../schema.js';

type CredentialLookup = {
  provider: string;
  userId: string;
  purpose: string;
};

export class AuthCredentialsRepository {
  constructor(private readonly db: Database) {}

  async findCredential({ provider, userId, purpose }: CredentialLookup) {
    return this.db
      .query<AuthCredentialRow, CredentialLookup>(`
        SELECT
          id,
          provider,
          purpose,
          username,
          user_id,
          access_token,
          refresh_token,
          expires_at,
          scopes,
          created_at,
          updated_at
        FROM auth_credentials
        WHERE provider = $provider
          AND user_id = $userId
          AND purpose = $purpose
        LIMIT 1
      `)
      .get({
        provider,
        userId,
        purpose,
      });
  }

  async upsertCredential(row: UpsertAuthCredentialRow) {
    this.db
      .query<never, UpsertAuthCredentialRow>(`
        INSERT INTO auth_credentials (
          provider,
          purpose,
          username,
          user_id,
          access_token,
          refresh_token,
          expires_at,
          scopes
        )
        VALUES (
          $provider,
          $purpose,
          $username,
          $user_id,
          $access_token,
          $refresh_token,
          $expires_at,
          $scopes
        )
        ON CONFLICT(provider, user_id, purpose) DO UPDATE SET
          username = excluded.username,
          access_token = excluded.access_token,
          refresh_token = excluded.refresh_token,
          expires_at = excluded.expires_at,
          scopes = excluded.scopes,
          updated_at = CURRENT_TIMESTAMP
      `)
      .run(row);
  }
}
