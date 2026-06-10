import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type { MessageHandler, MessageHandlerResult } from './_handler.interface.js';

const HANDLER_NAME = 'filter-out';
const FILTERED_OUT_MESSAGE_PARTS = new Set<string>([
  // 'розвіка',
  'невідомий рецепт!',
  'спочатку повернись на берег! 🚣',
  'зараз немає боса!',
  'у вас немає депозиту!',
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
  // '@gazdazubb, ти вже виконав дейлі квест сьогодні! Завтра буде новий 📋✅'
  'ти вже виконав дейлі квест сьогодні',
  // for some reason adressee is not extracted from this message
  // "@papagelu, немає насіння! Купи на базарі або знайди під час активностей",
  'немає насіння! Купи на базарі або знайди під час активностей',
  // "@kaktusoidka, Не вистачає ресурсів! 🪵дерево: 59/150",
  'Не вистачає ресурсів! 🪵дерево',
]);

export const filterOutMessageHandler: MessageHandler = {
  name: HANDLER_NAME,
  handle(data: MessageEventEnvelope): MessageHandlerResult {
    const rawMessage = data.transformedEvent.message.trim();

    for (const part of FILTERED_OUT_MESSAGE_PARTS) {
      if (rawMessage.includes(part)) {
        return null;
      }
    }

    return data;
  },
};
