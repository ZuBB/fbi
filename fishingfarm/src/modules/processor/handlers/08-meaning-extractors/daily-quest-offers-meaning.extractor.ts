import type { StateMeaning } from '../../../../shared/protocol/chat.js';

export type DailyQuestOfferState = {
  number: number;
  title: string;
  reward: number;
};

const DAILY_QUEST_OFFERS_STATE = 'daily-quest-offers';
const OFFERS_PREFIX = 'Дейлі квести:';
const OFFERS_END = ' — ';
const OFFER_SEPARATOR = ' | ';
// '1. Спіймай епічну рибу (360💰)'
const OFFER_PATTERN =
  /^(?<number>\d+)\.\s+(?<title>.+?)\s+\((?<reward>\d+)💰\)$/u;

const parseOffer = (segment: string): DailyQuestOfferState[] => {
  const groups = segment.trim().match(OFFER_PATTERN)?.groups;

  return groups?.number && groups.title && groups.reward
    ? [
        {
          number: Number(groups.number),
          title: groups.title,
          reward: Number(groups.reward),
        },
      ]
    : [];
};

// 'Дейлі квести: 1. Спіймай епічну рибу (360💰) | 2. Видобути 10 каменю
// (480💰) | 3. Накопати 3 черв'яки (210💰) — !дейлі <номер>'
// Offers that do not parse are left out.
export const extractDailyQuestOffersMeaning = (
  message: string,
): StateMeaning | null => {
  if (!message.startsWith(OFFERS_PREFIX)) return null;

  const end = message.lastIndexOf(OFFERS_END);
  const list = message.slice(
    OFFERS_PREFIX.length,
    end === -1 ? undefined : end,
  );

  return {
    objectType: DAILY_QUEST_OFFERS_STATE,
    state: { offers: list.split(OFFER_SEPARATOR).flatMap(parseOffer) },
  };
};
