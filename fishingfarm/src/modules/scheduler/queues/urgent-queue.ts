import type { AppDatabase } from '../../../infra/db/client.js';
import type { SchedulerMessageInput } from '../scheduler.types.js';
import { DEFAULT_PRIORITY } from '../scheduler.utils.js';
import { PersistentQueue } from './persistent-queue.js';

export class UrgentQueue extends PersistentQueue {
  constructor(db: AppDatabase, changed: () => void) { super(db, 'urgent', changed); }
  prependMessageToHead(message: SchedulerMessageInput): string {
    return this.enqueue(message, DEFAULT_PRIORITY, 'head');
  }
  appendMessage(message: SchedulerMessageInput): string {
    return this.enqueue(message, DEFAULT_PRIORITY, 'tail');
  }
}
