// Expeditions for the fake game. Replies use texts recorded in July 2026;
// the ones marked "assumed" have not been seen yet.
import { GameLocation, type GamePlayer } from './fake-game.js';

export type GameExpedition = { title: string; endsAt: number };

type Offer = { title: string; icon: string; level: number; minutes: number };

const COMMAND = 'експедиція';
const STATUS = 'статус';
const COLLECT = 'забрати';
const EXPEDITION_LEVEL = 10;
const MINUTE_MS = 60_000;
const COOLDOWN_MS = 30 * MINUTE_MS;
// By the argument, which the game takes only in this letter case.
const OFFERS = new Map<string, Offer>([
  ['Джунглі', { title: 'Джунглі', icon: '🌴', level: 10, minutes: 120 }],
  ['Печери', { title: 'Печери', icon: '🦇', level: 11, minutes: 150 }],
  ['Руїни', { title: 'Руїни', icon: '🏛️', level: 12, minutes: 180 }],
  ['Вулкан', { title: 'Вулкан', icon: '🌋', level: 13, minutes: 210 }],
]);
// The finds, with the icons the loot and the inventory show.
export const EXPEDITION_GOODS = new Map([
  ['Кристал Джунглів', '💎'],
  ['Екзотична квітка', '🌺'],
  ['Печерний діамант', '💠'],
  ['Сталактит', '🪨'],
  ['Артефакт руїн', '🏺'],
  ['Стародавня монета', '🪙'],
]);

// '3г', '2г 30хв'
const duration = (minutes: number): string =>
  minutes % 60 === 0
    ? `${minutes / 60}г`
    : `${Math.floor(minutes / 60)}г ${minutes % 60}хв`;

// '0г 8хв': whole minutes, rounded down.
const timeLeft = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE_MS);

  return `${Math.floor(minutes / 60)}г ${minutes % 60}хв`;
};

const used = (player: GamePlayer): number =>
  [...player.goods.values()].reduce((sum, quantity) => sum + quantity, 0);

const none = (player: GamePlayer): string =>
  `@${player.login}, ти не на експедиції 🗺️`;

const list = (player: GamePlayer): string => {
  const open = [...OFFERS.values()]
    .filter((offer) => offer.level <= player.level)
    .map(
      (offer) =>
        `${offer.icon}${offer.title} (рів.${offer.level}, ${duration(offer.minutes).replace(' ', '')})`,
    );

  return `🗺️ @${player.login}, доступні експедиції: ${open.join(' | ')} — !експедиція <назва>`;
};

const status = (player: GamePlayer, at: number): string | null => {
  const out = player.expedition;
  const name = `@${player.login}`;

  if (!out) {
    return null;
  }

  return out.endsAt > at
    ? `🗺️ ${name}, експедиція до ${out.title}... Залишилось: ${timeLeft(out.endsAt - at)}`
    : `🗺️ ${name}, експедиція до ${out.title} завершена! Напиши !експедиція забрати щоб отримати лут 🎒`;
};

// A full inventory loses the whole haul, and the cooldown starts anyway.
const collect = (player: GamePlayer, at: number): string => {
  const out = player.expedition;
  const loot = player.expeditionLoot;
  const count = loot.reduce((sum, [, quantity]) => sum + quantity, 0);

  if (!out) {
    return none(player);
  }

  // Assumed: the status, before the expedition is back.
  if (out.endsAt > at) {
    return status(player, at) ?? none(player);
  }

  const done = `🗺️ @${player.login}, експедиція до ${out.title} завершена! Здобич:`;

  player.expedition = null;
  player.expeditionReadyAt = at + COOLDOWN_MS;
  player.harvests += 1;

  if (count === 0) {
    return `${done} нічого 😔`;
  }

  if (used(player) + count > player.inventoryTotal) {
    return `${done} нічого 😔 | 🎒 Інвентар повний!`;
  }

  for (const [item, quantity] of loot) {
    player.goods.set(item, (player.goods.get(item) ?? 0) + quantity);
  }

  return `${done} ${loot
    .map(
      ([item, quantity]) =>
        `${EXPEDITION_GOODS.get(item) ?? ''}${item}x${quantity}`,
    )
    .join(' ')}`;
};

const launch = (player: GamePlayer, arg: string, at: number): string => {
  const name = `@${player.login}`;
  const offer = OFFERS.get(arg);

  // Seen on a meadow trip, 2026-11-19.
  if (
    player.location === GameLocation.Mine ||
    player.location === GameLocation.Meadow
  ) {
    return `${name}, ти зараз зайнятий! 🗺️`;
  }

  // Assumed: the usual answer at sea.
  if (player.location !== GameLocation.Shore) {
    return `${name}, спочатку повернись на берег! 🚣`;
  }

  // Assumed: the status, while one is out.
  if (player.expedition) {
    return status(player, at) ?? none(player);
  }

  if (!offer) {
    return `${name}, невідома локація! !експедиція щоб побачити список 🗺️`;
  }

  if (offer.level > player.level) {
    return `${name}, потрібен ${offer.level} рівень для експедицій! 🗺️`;
  }

  if (player.expeditionReadyAt > at) {
    return `${name}, кулдаун на експедицію: ${Math.floor((player.expeditionReadyAt - at) / MINUTE_MS)}хв 🗺️`;
  }

  player.expedition = {
    title: offer.title,
    endsAt: at + offer.minutes * MINUTE_MS,
  };
  player.launches += 1;

  return `🗺️ ${name} вирушив в експедицію: ${offer.icon}${offer.title}! Тривалість: ${duration(offer.minutes)} | !експедиція статус`;
};

// `експедиція`, `експедиція статус`, `експедиція забрати`, `експедиція <Назва>`,
// each with or without '!'; null for any other text.
export const expeditionReply = (
  player: GamePlayer,
  text: string,
  at: number,
): string | null => {
  if (text !== COMMAND && !text.startsWith(`${COMMAND} `)) {
    return null;
  }

  const arg = text.slice(COMMAND.length).trim();

  if (player.level < EXPEDITION_LEVEL) {
    return `@${player.login}, потрібен ${EXPEDITION_LEVEL} рівень для експедицій! 🗺️`;
  }

  switch (arg) {
    case STATUS:
      return status(player, at) ?? none(player);
    case COLLECT:
      return collect(player, at);
    case '':
      return status(player, at) ?? list(player);
    default:
      return launch(player, arg, at);
  }
};
