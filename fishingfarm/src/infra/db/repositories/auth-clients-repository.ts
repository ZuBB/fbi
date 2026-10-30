import { eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../client.js';
import { authClients } from '../schema.js';

export type AuthClient = { clientId: string; clientSecret: string };

export class AuthClientsRepository {
  constructor(private readonly db: AppDatabase) {}

  find(provider: string): AuthClient | null {
    const row = this.db
      .select()
      .from(authClients)
      .where(eq(authClients.provider, provider))
      .get();
    return row
      ? { clientId: row.client_id, clientSecret: row.client_secret }
      : null;
  }

  save(provider: string, client: AuthClient): void {
    this.db
      .insert(authClients)
      .values({
        provider,
        client_id: client.clientId,
        client_secret: client.clientSecret,
      })
      .onConflictDoUpdate({
        target: authClients.provider,
        set: {
          client_id: client.clientId,
          client_secret: client.clientSecret,
          updated_at: sql`CURRENT_TIMESTAMP`,
        },
      })
      .run();
  }
}
