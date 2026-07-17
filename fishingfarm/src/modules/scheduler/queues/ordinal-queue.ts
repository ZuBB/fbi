import type { AppDatabase } from '../../../infra/db/client.js';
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
    const result = this.db.$client.query<unknown, [number, number]>(`
      UPDATE outgoing_messages SET priority = ?2, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?1 AND backend = 'ordinal' AND status = 'pending'
    `).run(rowId, priority);
    this.notifyChanged();
    return result.changes > 0;
  }
}
