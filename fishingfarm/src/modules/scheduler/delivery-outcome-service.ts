import type { AppDatabase } from '../../infra/db/client.js';
import { BuffsRepository } from '../../infra/db/index.js';
import type { ServiceLifecycle } from '../../shared/index.js';
import type { MessageScheduler } from './message-scheduler.js';

const DELIVERY_OUTCOME_POLL_INTERVAL_MS = 250;

const RETURN_COMMAND_FRAGMENT = 'повернутись';

const isReturnCommand = (message: string): boolean =>
  message.trim().replace(/^!/, '').toLowerCase() === RETURN_COMMAND_FRAGMENT;

export const createDeliveryOutcomeService = (
  scheduler: MessageScheduler,
  db: AppDatabase,
): ServiceLifecycle => {
  const buffs = new BuffsRepository(db);
  let timer: ReturnType<typeof setInterval> | null = null;
  const unsubscribe = scheduler.onSent((message): void => {
    if (isReturnCommand(message.message))
      buffs.endLocation(new Date().toISOString());
  });
  const tick = (): void => {
    scheduler.materializeDueActions();
    scheduler.processSentOutcomes();
  };
  return {
    async start(): Promise<void> {
      tick();
      timer = setInterval(tick, DELIVERY_OUTCOME_POLL_INTERVAL_MS);
    },
    async stop(): Promise<void> {
      if (timer) clearInterval(timer);
      timer = null;
      unsubscribe();
    },
  };
};
