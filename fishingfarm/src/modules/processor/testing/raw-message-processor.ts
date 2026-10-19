import {
  FishingPoliceQuestionsRepository,
  GoodsRepository,
  type AppDatabase,
} from '../../../infra/db/index.js';
import { FISHING_BOT_NAME } from '../../../shared/constants/chat.js';
import type { MessageScheduler } from '../../scheduler/index.js';
import { createHandlersDispatcher } from '../handlers/index.js';
import { toMessageJobData } from '../processor-ingress.js';

export type RawMessage = {
  text: string;
  at: Date;
  author?: string;
  id?: string;
  recordedAt?: Date;
};

const CHANNEL = `#${FISHING_BOT_NAME}`;
const ID_PREFIX = 'raw-';

// Runs raw chat lines through the production processor pipeline for tests.
export const createRawMessageProcessor = (options: {
  db: AppDatabase;
  legacyReactions?: boolean;
  now?: () => Date;
  scheduler: MessageScheduler;
}): ((message: RawMessage) => Promise<string>) => {
  let sequence = 0;
  let recordedAt: Date | null = null;
  const dispatcher = createHandlersDispatcher({
    db: options.db,
    legacyReactions: options.legacyReactions ?? false,
    now: (): Date => recordedAt ?? options.now?.() ?? new Date(),
    ollamaQuestionQueue: { add: async (): Promise<unknown> => undefined },
    repositories: {
      fishingPoliceQuestionsRepository: new FishingPoliceQuestionsRepository(
        options.db,
      ),
      goodsRepository: new GoodsRepository(options.db),
    },
    scheduler: options.scheduler,
  });

  return async (message: RawMessage): Promise<string> => {
    sequence += 1;
    const id = message.id ?? `${ID_PREFIX}${sequence}`;
    const author = message.author ?? FISHING_BOT_NAME;

    recordedAt = message.recordedAt ?? null;
    await dispatcher.process(
      toMessageJobData({
        channel: CHANNEL,
        message: message.text,
        self: false,
        tags: {
          id,
          username: author.toLowerCase(),
          'display-name': author,
          'tmi-sent-ts': String(message.at.getTime()),
        },
      }),
    );
    recordedAt = null;

    return id;
  };
};
