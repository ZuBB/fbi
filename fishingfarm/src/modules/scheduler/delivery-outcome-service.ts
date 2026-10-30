import type { AppDatabase } from '../../infra/db/client.js';
import { BuffsRepository, PlayersRepository } from '../../infra/db/index.js';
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
  const players = new PlayersRepository(db);
  let timer: ReturnType<typeof setInterval> | null = null;
  // Returning ends the sender's location; rows without a player are the main one's.
  const unsubscribe = scheduler.onSent((message): void => {
    if (!isReturnCommand(message.message)) return;
    const playerId = message.playerId ?? players.findMain()?.id;
    if (playerId) buffs.endLocation(playerId, new Date().toISOString());
  });
  const tick = (): void => {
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
