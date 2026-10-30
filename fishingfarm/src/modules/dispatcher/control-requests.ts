import { createHash } from 'node:crypto';

import { eq } from 'drizzle-orm';

import type { AppDatabase } from '../../infra/db/index.js';
import { controlRequests } from '../../infra/db/schema.js';
import type { ControlOutcome } from './lifecycle.js';

const HASH_ALGORITHM = 'sha256';
const HEX_ENCODING = 'hex';
const IMMEDIATE_TRANSACTION = 'immediate';

const hashOf = (payload: unknown): string =>
  createHash(HASH_ALGORITHM)
    .update(JSON.stringify(payload))
    .digest(HEX_ENCODING);

// Retried controls carry the same request ID and must not run twice.
export const runOnce = (
  db: AppDatabase,
  requestId: string,
  payload: unknown,
  now: Date,
  execute: () => ControlOutcome,
): ControlOutcome =>
  db.transaction(
    (): ControlOutcome => {
      const payloadHash = hashOf(payload);
      const previous = db
        .select()
        .from(controlRequests)
        .where(eq(controlRequests.id, requestId))
        .get();

      if (previous) {
        return previous.payload_hash === payloadHash
          ? (JSON.parse(previous.result) as ControlOutcome)
          : {
              ok: false,
              error: `Request ${requestId} was used for another action`,
            };
      }

      const result = execute();

      db.insert(controlRequests)
        .values({
          id: requestId,
          payload_hash: payloadHash,
          result: JSON.stringify(result),
          created_at: now.toISOString(),
        })
        .run();

      return result;
    },
    { behavior: IMMEDIATE_TRANSACTION },
  );
