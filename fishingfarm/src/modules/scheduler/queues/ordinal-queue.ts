import { and, eq, sql } from 'drizzle-orm';

import type { AppDatabase } from '../../../infra/db/client.js';
import { outgoingMessages } from '../../../infra/db/schema.js';
import type { OrdinalPriority, SchedulerId, SchedulerMessageInput } from '../scheduler.types.js';
import { DEFAULT_PRIORITY, parseOutgoingId, validatePriority } from '../scheduler.utils.js';
import { PersistentQueue } from './persistent-queue.js';

export class OrdinalQueue extends PersistentQueue {
  constructor(db: AppDatabase, private readonly notifyChanged: () => void) {
    super(db, 'ordinal', notifyChanged);
  }
  appendMessage(message: SchedulerMessageInput, priority: OrdinalPriority = DEFAULT_PRIORITY): string {
    validatePriority(priority);
    return this.enqueue(message, priority, 'tail');
  }
  reprioritize(id: SchedulerId, priority: OrdinalPriority): boolean {
    validatePriority(priority);
    const rowId = parseOutgoingId(id);
    if (!rowId) return false;
    const result = this.db.update(outgoingMessages).set({
      priority,
      updated_at: sql`CURRENT_TIMESTAMP`,
    }).where(and(
      eq(outgoingMessages.id, rowId),
      eq(outgoingMessages.backend, 'ordinal'),
      eq(outgoingMessages.status, 'pending'),
    )).run();
    this.notifyChanged();
    return result.changes > 0;
  }
}
