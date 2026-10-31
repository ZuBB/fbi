import type { MessageEventEnvelope } from '../../../shared/protocol/chat.js';
import type {
  MessageHandler,
  MessageHandlerResult,
} from './_handler.interface.js';

const HANDLER_NAME = 'filter-out';
const FILTERED_OUT_MESSAGE_PARTS = new Set<string>([
  // 'розвіка',
  'невідомий рецепт!',
  'зараз немає боса!',
  'у вас немає депозиту!',
  'банк працює тільки на березі!',
  'невідома культура!',
  'максимальний рівень',
  'вкажи слот',
  'недостатньо хутра!',
  'не можна купувати на воді!',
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
  // '🌾 @gazdazubb, у тебе 1 дозрілих культур! !врожай (зігниють через ~23г)'
  'дозрілих культур! !врожай (зігниють через',
  // {t: null, m: 'недостатньо коштів! Є 194159💰'}
  'недостатньо коштів! Є',
  // {t: null, m: 'на базарі немає 🌺Лотос!'}
  'на базарі немає',
  // for some reason adressee is not extracted from this message
  // "@papagelu, немає насіння! Купи на базарі або знайди під час активностей",
  'немає насіння! Купи на базарі або знайди під час активностей',
  // "@kaktusoidka, Не вистачає ресурсів! 🪵дерево: 59/150",
  'Не вистачає ресурсів!',
  // "@kaktusoidka, 📖 Повний гайд по рибалці: https://bot.neohomka.com/guide"
  'Повний гайд по рибалці',
  // "@neohomka, недостатньо хутра! Професійний спінінг коштує 23000, у тебе 4957 💰",
  'недостатньо хутра',
  // "@kaktusoidka, Серп вже максимального рівня! 💎",
  'Серп вже максимального рівня!',
  // "@kaktusoidka, Лопата вже максимального рівня! 💎",
  'Лопата вже максимального рівня!',
  // "@papagelu, грядка порожня (овочі вже в інвентарі). !посадити <культура> 🌱",
  'грядка порожня (овочі вже в інвентарі). !посадити <культура>',
  // "@gazdazubb, зачекайте 1г 59хв після зняття вкладу!",
  'після зняття вкладу!',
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
