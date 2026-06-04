import type { Queue } from 'bullmq';
import { createLogger } from '../../../shared/logging/logger.js';
import type { MessageEventEnvelope, MessageJobData } from '../../../shared/protocol/chat.js';

type Logger = ReturnType<typeof createLogger>;

type CreateFilterOutMessageWorkerHandlerOptions = {
  logger: Logger;
  normalizeMessageQueue: Queue<MessageJobData, unknown, string>;
  onReceived?: () => void;
  onDiscarded?: () => void;
};

const WORKER_NAME = 'filter-out';
const FILTERED_OUT_MESSAGE_SET = new Set<string>([
  'syd',
  'а',
  'розвіка',
  'невідомий рецепт!',
  'спочатку повернись на берег! 🚣',
  'зараз немає боса!',
  'у вас немає депозиту!'
]);
const FILTERED_OUT_MESSAGE_PARTS = new Set([
  'банк працює тільки на березі!',
  'дозрілих культур! !врожай (зігниють через',
  'невідома культура!',
  'невідомий рецепт!',
  'немає насіння!',
  'Не вистачає ресурсів',
  'напої тепер готуються вдома',
  'не вистачає',
  'немає знайдених позицій',
  'ще один баф і ліміт',
  'максимальний рівень',
  'вкажи слот',
  'ти вже на воді!',
  'недостатньо хутра!',
  'не можна купувати на воді!',
  'ти зараз збираєш',
  'у тебе немає',
  // TODO this need to be tested
  'немає активної історії',
  'невідомий предмет!',
  'інвентар повний',
  'всі грядки зайняті!',
  'потрібен рівень ',
  'не вдалося створити гільдію',
  'ти не в гільдії',
  'максимум 120 хвилин',
  // {t: null, m: 'ти вже отримав бонус сьогодні! Приходь завтра 🌅'}
  'ти вже отримав бонус сьогодні',
  // {t: null, m: 'недостатньо коштів! Є 194159💰'}
  'недостатньо коштів! Є',
  // {t: null, m: 'на базарі немає 🌺Лотос!'}
  'на базарі немає',
]);

export function createFilterOutMessageWorkerHandler({
  logger,
  normalizeMessageQueue,
  onReceived,
  onDiscarded,
}: CreateFilterOutMessageWorkerHandlerOptions) {
  return async (job: { data: MessageJobData }) => {
    onReceived?.();

    const rawMessage = job.data.event.originalEvent.message.trim();

    if (FILTERED_OUT_MESSAGE_SET.has(rawMessage)) {
      onDiscarded?.();
      return;
    }

    for (const part of FILTERED_OUT_MESSAGE_PARTS) {
      if (rawMessage.includes(part)) {
        onDiscarded?.();
        return;
      }
    }

    const event: MessageEventEnvelope = {
      ...job.data.event,
      transformedEvent: { ...job.data.event.transformedEvent },
      serviceFields: {
        ...job.data.event.serviceFields,
        processedAt: new Date().toISOString(),
        worker: WORKER_NAME,
      },
    };

    await normalizeMessageQueue.add('normalize-message', { event });
  };
}
