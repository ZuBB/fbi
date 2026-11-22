// A small model of the game for dispatcher simulations. Replies use texts
// recorded from production chat so they run through the real detectors.
import {
  EXPEDITION_GOODS,
  expeditionReply,
  levelReply,
  nextLevelXp,
  type GameExpedition,
} from './fake-expeditions.js';

export enum GameLocation {
  Sea = 'sea',
  Shore = 'shore',
  Mine = 'mine',
  Meadow = 'meadow',
}

export type GamePlayer = {
  login: string;
  location: GameLocation;
  load: number;
  capacity: number;
  boatLevel: number;
  rodReadyAt: number;
  scoutReadyAt: number;
  // Each tool rests after the player returns, however long the trip.
  shovelReadyAt: number;
  sickleReadyAt: number;
  activityEndsAt: number | null;
  // When the current trip began. A trip mints its goods into the inventory
  // as it goes, one batch every five minutes.
  activityStartedAt: number | null;
  // Batches the current trip has put into the inventory so far.
  batchesMinted: number;
  // One batch of what a mine trip mints.
  mineLoot: [string, number][];
  // One batch of what a meadow trip mints.
  meadowLoot: [string, number][];
  // 0 below extended prestige; the profile then shows neither ★ nor ✦.
  extendedPrestige: number;
  // Lv. in the profile: 7 by default, 10 with an extended prestige.
  level: number;
  // The XP total, shown in the profile and checked by `рівень`. Null keeps the
  // profile's recorded numbers and counts as enough for any level.
  xp: number | null;
  // The inventory's room, counted in items.
  inventoryTotal: number;
  // The expedition out, or back with its loot waiting; null when none.
  expedition: GameExpedition | null;
  // No launch before this time: 30 minutes after the latest harvest.
  expeditionReadyAt: number;
  // What every harvest brings.
  expeditionLoot: [string, number][];
  // Expeditions launched and harvested so far.
  launches: number;
  harvests: number;
  scouted: boolean;
  // Lost replies: the game hears the command but its answer never arrives.
  silent: boolean;
  // Inventory counts by the item's game name.
  goods: Map<string, number>;
  // What the player did today; newDay() clears it.
  bonusClaimed: boolean;
  wished: boolean;
  quest: string | null;
  // Since 2026-11 the game names the asker in its quest offers; it used to
  // post them without an addressee.
  addressedOffers: boolean;
  // Fur on hand, as `баланс` shows it; nothing else here changes it.
  fur: number;
  deposit: GameDeposit | null;
  // No new deposit before this time, set by a withdrawal.
  bankReopensAt: number;
};

export type GameDeposit = { amount: number; payout: number; maturesAt: number };

export type GameEvent = { at: number; text: string };

export type GameRaid = {
  hp: number;
  maxHp: number;
  startsAt: number;
  started: boolean;
  // Nobody has seen a raid boss outlast its fight; here it just leaves.
  leavesAt: number;
};

export type GameBoss = {
  marker: string;
  name: string;
  hp: number;
  maxHp: number;
  fleesAt: number;
  damage: Map<string, number>;
};

const REPLY_DELAY_MS = 300;
const BOSS_LIFETIME_MS = 15 * 60_000;
const BOSS_HP = 3_000;
const RAID_BOSS = '🗿 Морський Голем (тір 1)';
const RAID_DELAY_MS = 120_000;
const RAID_FIGHT_MS = 15 * 60_000;
const RAID_MIN_MEMBERS = 3;
const ATTACK_COOLDOWN_MS = 20_000;
const ATTACK_DAMAGE = 300;
const COOLDOWN_MS = 300_000;
const DEFAULT_ACTIVITY_MINUTES = 5;
const ACTIVITY_STEP_MINUTES = 5;
const LONGEST_ACTIVITY_MINUTES = 120;
const BATCH_MS = 300_000;
// 'копати', or 'копати 120' for a trip of that many minutes.
const ACTIVITY_PATTERN = /^(копати|збирати)(?: (\S+))?$/u;
// Each boat a level reaches, as the upgrade announces it.
const BOATS = new Map([
  [2, '🚣 Баркас! Ємність: 35'],
  [3, '⛵ Шхуна! Ємність: 55'],
  [4, '🚢 Бригантина! Ємність: 80'],
  [5, '🛳️ Галеон! Ємність: 110'],
]);
const MAX_BOAT_LEVEL = 5;
const SELL_PREFIX = 'продати ';
const QUEST_PREFIX = 'дейлі ';
const QUEST_CANCEL = 'відмінити';
// Every player is offered the same quests; the second pays least.
const QUEST_OFFERS: [string, number][] = [
  ['Видобути 10 каменю', 480],
  ['Спіймай 5 Бичків', 210],
  ['Зібрати 10 трав', 510],
];
const QUEST_OFFERS_TEXT = `Дейлі квести: ${QUEST_OFFERS.map(
  ([title, reward], index) => `${index + 1}. ${title} (${reward}💰)`,
).join(' | ')} — !дейлі <номер>`;
const SELL_ALL = 'все';
const DEPOSIT_PREFIX = 'вклад ';
const LOCKED_DEPOSIT_PATTERN = /^(\d+) лок$/u;
const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const DEPOSIT_MS = 10 * HOUR_MS;
const DEPOSIT_RATE = 1.05;
const BANK_REOPEN_MS = 2 * HOUR_MS;
const DEPOSIT_MAX = 500_000;
const BANK_OFFER =
  'депозит (макс 500,000🪶): !вклад <сума> — 3% за 10г (можна зняти) | !вклад <сума> лок — 5% за 10г (не можна зняти достроково)';
const PRICE = 65;
// What the market trades, with the icons the inventory shows.
const MARKET_GOODS = new Map([
  ['Морква', '🥕'],
  ['Морська сіль', '🧂'],
  ['Гриб', '🍄'],
  ['Ягоди', '🫐'],
  ['Лотос', '🪷'],
  ['Коралова ягода', '🪸'],
  ['Пальмова олія', '🫒'],
  ["Черв'як", '🪱'],
  ['Кремінь', '🔥'],
  ['Насіння моркви', '🌱'],
  ['Насіння помідора', '🍒'],
]);
// Each return brings manor resources, which the inventory never lists, and goods.
const MINE_LOOT: [string, number][] = [
  ['Коралова ягода', 2],
  ["Черв'як", 2],
];
const MEADOW_LOOT: [string, number][] = [
  ['Гриб', 3],
  ['Ягоди', 1],
];

const label = (name: string, quantity: number): string =>
  `${MARKET_GOODS.get(name) ?? EXPEDITION_GOODS.get(name) ?? ''}${name} x${quantity}`;

const waitText = (ms: number): string => {
  const seconds = Math.ceil(ms / 1_000);

  return `${Math.floor(seconds / 60)}хв ${seconds % 60}с`;
};

// '3г 2хв' or '26хв', rounded down to the minute.
const bankTime = (ms: number): string => {
  const minutes = Math.floor(ms / MINUTE_MS);
  const hours = Math.floor(minutes / 60);

  return hours > 0 ? `${hours}г ${minutes % 60}хв` : `${minutes}хв`;
};

// Trips last a multiple of 5 minutes, at most 120; anything else is the default.
const activityMinutes = (arg = ''): number => {
  const minutes = /^\d+$/u.test(arg) ? Number(arg) : 0;

  if (minutes === 0 || minutes % ACTIVITY_STEP_MINUTES !== 0) {
    return DEFAULT_ACTIVITY_MINUTES;
  }

  return Math.min(minutes, LONGEST_ACTIVITY_MINUTES);
};

const questOffers = (player: GamePlayer): string =>
  player.addressedOffers
    ? `📋 @${player.login} ${QUEST_OFFERS_TEXT}`
    : `📋 ${QUEST_OFFERS_TEXT}`;

export class FakeGame {
  private readonly players = new Map<string, GamePlayer>();
  private pending: GameEvent[] = [];
  private guildRaid: GameRaid | null = null;
  private readonly attackReadyAt = new Map<string, number>();
  // Guild members the game counts for a raid, and the boss's health.
  raidMembers = 7;
  raidHp = 3_000;

  private seaBoss: GameBoss | null = null;

  get raid(): GameRaid | null {
    return this.guildRaid;
  }

  get boss(): GameBoss | null {
    return this.seaBoss;
  }

  spawnBoss(at: number, marker = '🐙', name = 'Гігантський Восьминіг'): void {
    this.seaBoss = {
      marker,
      name,
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      fleesAt: at + BOSS_LIFETIME_MS,
      damage: new Map(),
    };
    this.pending.push({
      at,
      text: `${marker} ${name} АТАКУЄ! HP: ${BOSS_HP} | У вас 15 хвилин! Пишіть !атака ⚔️`,
    });
  }

  // The boss is gone, but its broadcast never reaches the bot.
  loseBoss(): void {
    this.seaBoss = null;
  }

  // Someone outside the team lands the killing blow.
  defeatBoss(at: number, top: string): void {
    const boss = this.seaBoss;

    if (boss) {
      this.pending.push({
        at,
        text: `${boss.marker} ${boss.name} ПЕРЕМОЖЕНИЙ! 🎉 Учасники (${boss.damage.size + 1}) отримали по 800💰! Топ: ${top}`,
      });
      this.seaBoss = null;
    }
  }

  addPlayer(login: string, state: Partial<GamePlayer> = {}): GamePlayer {
    const player: GamePlayer = {
      login,
      location: GameLocation.Shore,
      load: 0,
      capacity: 110,
      boatLevel: MAX_BOAT_LEVEL,
      rodReadyAt: 0,
      scoutReadyAt: 0,
      shovelReadyAt: 0,
      sickleReadyAt: 0,
      activityEndsAt: null,
      activityStartedAt: null,
      batchesMinted: 0,
      mineLoot: MINE_LOOT,
      meadowLoot: MEADOW_LOOT,
      extendedPrestige: 0,
      level: (state.extendedPrestige ?? 0) > 0 ? 10 : 7,
      xp: null,
      inventoryTotal: 270,
      expedition: null,
      expeditionReadyAt: 0,
      expeditionLoot: [['Кристал Джунглів', 1]],
      launches: 0,
      harvests: 0,
      scouted: false,
      silent: false,
      goods: new Map([
        ['Морква', 9],
        ['Морська сіль', 18],
      ]),
      bonusClaimed: false,
      wished: false,
      quest: null,
      addressedOffers: true,
      fur: 0,
      deposit: null,
      bankReopensAt: 0,
      ...state,
    };

    this.players.set(login, player);
    return player;
  }

  player(login: string): GamePlayer {
    const player = this.players.get(login);

    if (!player) {
      throw new Error(`Unknown game player ${login}`);
    }

    return player;
  }

  newDay(): void {
    for (const player of this.players.values()) {
      player.bonusClaimed = false;
      player.wished = false;
      player.quest = null;
    }
  }

  broadcast(text: string, at: number): void {
    this.pending.push({ at, text });
  }

  receive(login: string, rawText: string, at: number): void {
    const player = this.players.get(login);
    const text = rawText.trim().replace(/^!/u, '');

    if (!player) {
      return;
    }

    const replies = this.reply(player, text, at);

    if (!player.silent) {
      for (const reply of replies) {
        this.pending.push({ at: at + REPLY_DELAY_MS, text: reply });
      }
    }
  }

  takeDue(now: number): GameEvent[] {
    this.advanceRaid(now);
    this.advanceBoss(now);

    for (const player of this.players.values()) {
      this.mint(player, now);

      if (player.activityEndsAt !== null && player.activityEndsAt <= now) {
        const at = player.activityEndsAt;

        this.pending.push({ at, text: this.endActivity(player, at, false) });
      }
    }

    const due = this.pending
      .filter((event) => event.at <= now)
      .toSorted((left, right) => left.at - right.at);
    this.pending = this.pending.filter((event) => event.at > now);

    return due;
  }

  // oxlint-disable-next-line complexity
  private reply(player: GamePlayer, text: string, at: number): string[] {
    const name = `@${player.login}`;
    const busy = this.busyReply(player);

    if (text.startsWith(SELL_PREFIX)) {
      return [this.sell(player, text.slice(SELL_PREFIX.length))];
    }

    const expedition = expeditionReply(player, text, at);

    if (expedition) {
      return [expedition];
    }

    if (text === 'рівень') {
      const level = levelReply(player);

      return level ? [level] : [];
    }

    if (text.startsWith(QUEST_PREFIX)) {
      return [this.takeQuest(player, text.slice(QUEST_PREFIX.length))];
    }

    if (text === 'вклад' || text.startsWith(DEPOSIT_PREFIX)) {
      return this.bank(player, text.slice(DEPOSIT_PREFIX.length), at);
    }

    const activity = ACTIVITY_PATTERN.exec(text);

    if (activity) {
      const minutes = activityMinutes(activity[2]);

      return [
        this.startActivity(player, activity[1] === 'копати', at, minutes),
      ];
    }

    switch (text) {
      case 'виплисти':
        if (busy) return [busy];
        if (player.location === GameLocation.Sea) {
          return [`${name}, ти вже на воді! Лови рибу або !повернутись 🚣`];
        }
        player.location = GameLocation.Sea;
        player.load = 0;
        return [
          `🛳️ ${name} виплив! Галеон (${player.capacity} риб) | !рибалка ловити, !повернутись здати 🎣`,
        ];
      case 'повернутись':
        if (busy) return [busy];
        if (player.location !== GameLocation.Sea) {
          return [`${name}, ти не на воді! Напиши !виплисти 🚣`];
        }
        if (this.seaBoss) {
          return [
            `${name}, бос атакує! Не можна повернутись поки бос активний! !атака ⚔️`,
          ];
        }
        player.location = GameLocation.Shore;
        if (player.load === 0) {
          return [
            `🚣 ${name} повернувся з порожнім човном! Наступного разу пощастить 😅`,
          ];
        }
        player.load = 0;
        return [`🚣 ${name} здав 37 риб → +12788💰`];
      case 'р':
        if (busy) return [busy];
        if (player.rodReadyAt > at) {
          return [
            `${name}, вудка ще сохне! Зачекай ${waitText(player.rodReadyAt - at)} 🎣`,
          ];
        }
        player.rodReadyAt = at + COOLDOWN_MS;
        if (player.location === GameLocation.Sea) {
          player.load += 1;
          return [
            `🎣 ${name} зловив 🐟 Сазан! +386 хутро (+34xp) 🚣${player.load}/${player.capacity} ⏳23:41`,
          ];
        }
        return [`🎣 ${name} зловив 🐟 Сом! +212 хутро (+16xp) ⏳00:27`];
      case 'рейд':
        return this.summonRaid(player, at);
      // While both are up, the raid boss takes every attack.
      case 'атака':
        return this.guildRaid?.started
          ? this.attackRaid(player, at)
          : this.attackBoss(player, at);
      case 'стоп':
        // Production chat never recorded an answer with nothing to stop.
        return player.activityEndsAt === null
          ? []
          : [this.endActivity(player, at, true)];
      case 'розвідка':
        if (player.scoutReadyAt > at) {
          return [
            `${name}, зачекай ${waitText(player.scoutReadyAt - at)} перед наступною розвідкою!`,
          ];
        }
        player.scoutReadyAt = at + COOLDOWN_MS;
        player.scouted = true;
        return [
          `🗺️ ${name} знайшов ❄️ Крижане джерело (-15% кулдаун)! Напиши !пересунутись щоб перейти (3 хв)`,
        ];
      case 'пересунутись':
        if (!player.scouted) {
          return [`${name}, немає знайдених позицій! Спочатку !розвідка`];
        }
        player.scouted = false;
        return [
          `⚓ ${name} переміщується на ❄️ Крижане джерело (-15% кулдаун)! Бонус активний!`,
        ];
      case 'погода':
        return [
          '🌤️ Погода: 🌧️ Дощ | +30% улов | +19% рідкісні | ⏱️ закінчиться через 14хв',
        ];
      case 'подія':
        return [
          '🌊 Штиль: Кулдаун рибалки -30%! Лови частіше! | Залишилось: 26г 27хв',
        ];
      case 'бафивсе':
        return [`✨ ${name} бафи: 🎣+30%улов +13%рідк | 🎩+5%рідк | 🥾-26%кд`];
      case 'човен':
        return [
          `🛳️ ${name} — Галеон (рів.5) | Ємність: ${player.capacity} | +34% хутро, -30% кулдаун, +4% рідкісність | MAX 🏴‍☠️`,
        ];
      case 'човен покращити':
        if (player.location === GameLocation.Sea) {
          return [
            `${name}, не можна покращувати човен у морі! Спочатку !повернутись 🚣`,
          ];
        }
        if (player.boatLevel >= MAX_BOAT_LEVEL) {
          return [`${name}, Твій човен вже максимального рівня! 🏴‍☠️`];
        }
        player.boatLevel += 1;
        return [
          `⬆️🚢 ${name} покращив човен до рівня ${player.boatLevel} — ${BOATS.get(player.boatLevel)} 🎉`,
        ];
      case 'баланс':
        return [
          `💰 ${name}: ${player.fur} хутро (зароблено: ${player.fur}, витрачено: 0)`,
        ];
      case 'профіль':
        return [
          player.extendedPrestige > 0
            ? `${name}: ★23 ✦${player.extendedPrestige} Lv.${player.level} Бог рибалки (${this.profileXp(player, '60677/58000')}xp) | 👑Герцог | 🎣 Вудка Посейдона`
            : `${name}: Lv.${player.level} Ветеран (${this.profileXp(player, '8245/10000')}xp) | 👑Герцог | 🎣 Вудка Посейдона`,
        ];
      case 'бонус':
        if (player.bonusClaimed) {
          return [`${name}, ти вже отримав бонус сьогодні! Приходь завтра 🌅`];
        }
        player.bonusClaimed = true;
        return [
          `🎁 ${name} отримав щоденний бонус: +124 хутро! Серія: 🔥🔥 2/30 (x1.1)`,
        ];
      case 'бажання':
        if (player.wished) {
          return [
            `🌙 ${name}, ти вже загадував бажання сьогодні. Повертайся завтра! ✨`,
          ];
        }
        player.wished = true;
        return [`🌙 ${name} загадав бажання місяцю… +68💰!`];
      case 'дейлі':
        return [
          player.quest
            ? `📋 ${name}: ${player.quest} — 0/5 (відмінити: !дейлі відмінити)`
            : questOffers(player),
        ];
      case 'інв': {
        const items = [...player.goods]
          .filter(([, quantity]) => quantity > 0)
          .map(([item, quantity]) => label(item, quantity));
        const used = [...player.goods.values()].reduce((sum, n) => sum + n, 0);

        return [
          `🎒 ${name} (${used}/${player.inventoryTotal}): ${items.join(' | ')}`,
        ];
      }
      default:
        return [];
    }
  }

  // '58200/68000' for a player whose XP is set, else the recorded numbers.
  private profileXp(player: GamePlayer, recorded: string): string {
    return player.xp === null
      ? recorded
      : `${player.xp}/${nextLevelXp(player) ?? player.xp}`;
  }

  // '<item words> <quantity>': the quantity is a number, 'все', or absent.
  private sell(player: GamePlayer, request: string): string {
    const words = request.trim().split(/\s+/u);
    const last = words.at(-1) ?? '';
    const counted = last === SELL_ALL || /^\d+$/u.test(last);
    const asked = (counted ? words.slice(0, -1) : words).join(' ');
    const item = [...MARKET_GOODS.keys()].find(
      (candidate) => candidate.toLowerCase() === asked,
    );

    if (!item) {
      return `@${player.login}, невідомий товар!`;
    }

    const owned = player.goods.get(item) ?? 0;
    const quantity = last === SELL_ALL ? owned : Number(counted ? last : 1);

    if (owned === 0) {
      return `@${player.login}, у вас немає цього товару!`;
    }

    if (quantity > owned) {
      return `@${player.login}, у вас тільки ${owned} шт!`;
    }

    player.goods.set(item, owned - quantity);

    return `💰 @${player.login} продав на базар ${label(item, quantity)} за ${quantity * PRICE}💰 (${PRICE}💰/шт)`;
  }

  // A number the game does not offer brings the offers back.
  private takeQuest(player: GamePlayer, number: string): string {
    const name = `@${player.login}`;
    const offer = QUEST_OFFERS[Number(number) - 1];

    if (number === QUEST_CANCEL) {
      return this.cancelQuest(player);
    }

    if (player.quest) {
      return `📋 ${name}: ${player.quest} — 0/5 (відмінити: !дейлі відмінити)`;
    }

    if (!offer) {
      return questOffers(player);
    }

    player.quest = offer[0];

    return `📋 ${name} взяв дейлі квест: ${offer[0]}! Нагорода: ${offer[1]}💰`;
  }

  private cancelQuest(player: GamePlayer): string {
    const name = `@${player.login}`;

    if (!player.quest) {
      return `${name}, у тебе немає активного квесту!`;
    }

    player.quest = null;

    return `❌ ${name} відмінив дейлі квест. Можеш взяти інший — !дейлі`;
  }

  // `вклад` alone shows the deposit; with an amount and 'лок' it deposits,
  // and with 'забрати' it withdraws. Only a locked deposit is modelled.
  private bank(player: GamePlayer, request: string, at: number): string[] {
    const name = `@${player.login}`;
    const deposit = player.deposit;
    const locked = request.match(LOCKED_DEPOSIT_PATTERN);

    if (player.location !== GameLocation.Shore) {
      return [`${name}, банк працює тільки на березі!`];
    }

    if (request === 'забрати') {
      if (!deposit) {
        return [`${name}, у вас немає депозиту!`];
      }

      player.deposit = null;
      player.fur += deposit.payout;
      player.bankReopensAt = at + BANK_REOPEN_MS;
      return [
        `💎 ${name} зняв депозит: +${deposit.payout}💰 (з відсотками!) | Баланс: ${player.fur}💰`,
      ];
    }

    if (locked) {
      const amount = Number(locked[1]);

      if (deposit) {
        return [`${name}, у вас вже є депозит!`];
      }

      if (player.bankReopensAt > at) {
        return [
          `${name}, зачекайте ${bankTime(player.bankReopensAt - at)} після зняття вкладу!`,
        ];
      }

      // Production chat never recorded a refused amount.
      if (amount > player.fur || amount > DEPOSIT_MAX) {
        return [];
      }

      const payout = Math.round(amount * DEPOSIT_RATE);

      player.fur -= amount;
      player.deposit = { amount, payout, maturesAt: at + DEPOSIT_MS };
      return [`💎 ${name} вклав 🔒 ${amount}💰 під 5% на 10г → ${payout}💰`];
    }

    if (!deposit) {
      return [`💎 ${name}, ${BANK_OFFER}`];
    }

    if (deposit.maturesAt <= at) {
      return [
        `💎 ${name}, депозит дозрів! ${deposit.amount}→${deposit.payout}💰 | !вклад зняти`,
      ];
    }

    return [
      `💎 ${name}, 🔒 ${deposit.amount}→${deposit.payout}💰 (5%) ⏱️${bankTime(deposit.maturesAt - at)}`,
    ];
  }

  // The summons and the start go to the whole channel, without an addressee.
  private summonRaid(player: GamePlayer, at: number): string[] {
    if (this.raidMembers < RAID_MIN_MEMBERS) {
      return [
        `@${player.login}, потрібно мінімум ${RAID_MIN_MEMBERS} учасники для рейду (зараз ${this.raidMembers}).`,
      ];
    }

    // Production chat never recorded a summons during a raid.
    if (this.guildRaid) {
      return [];
    }

    const startsAt = at + RAID_DELAY_MS;

    this.guildRaid = {
      hp: this.raidHp,
      maxHp: this.raidHp,
      startsAt,
      started: false,
      leavesAt: startsAt + RAID_FIGHT_MS,
    };

    return [
      `⚔️ Гільдія ⚔️ РибоАгроРейх починає рейд на ${RAID_BOSS}! Бій через 2 хвилин. Учасники: gazdazubb, papagelu, kaktusoidka, ortusss, linenmornings, plainvale, thirdfile`,
    ];
  }

  private advanceRaid(now: number): void {
    const raid = this.guildRaid;

    if (raid && !raid.started && raid.startsAt <= now) {
      raid.started = true;
      this.pending.push({
        at: raid.startsAt,
        text: `⚔️ РЕЙД ПОЧАВСЯ! ${RAID_BOSS} | HP: ${raid.maxHp} | Гільдія: ⚔️ РибоАгроРейх | Атакуйте: !атака`,
      });
    }

    if (raid && raid.leavesAt <= now) {
      this.guildRaid = null;
    }
  }

  // The killing blow is a hit at HP 0, then the channel hears of the win.
  private attackRaid(player: GamePlayer, at: number): string[] {
    const name = `@${player.login}`;
    const raid = this.guildRaid;
    const readyAt = this.attackReadyAt.get(player.login) ?? 0;

    if (!raid?.started) {
      return [`${name}, зараз немає боса!`];
    }

    if (readyAt > at) {
      return [
        `${name}, кулдаун! Зачекай ${Math.ceil((readyAt - at) / 1_000)}с.`,
      ];
    }

    this.attackReadyAt.set(player.login, at + ATTACK_COOLDOWN_MS);
    raid.hp = Math.max(raid.hp - ATTACK_DAMAGE, 0);
    const hit = `${name} завдає ${ATTACK_DAMAGE} шкоди! 🗿 HP: ${raid.hp}/${raid.maxHp}`;

    if (raid.hp > 0) {
      return [hit];
    }

    this.guildRaid = null;

    return [
      hit,
      '🏆 ⚔️ РибоАгроРейх перемогли боса! Кожен отримав 3000 хутра + лут! Гільдія +500 XP.',
    ];
  }

  private advanceBoss(now: number): void {
    const boss = this.seaBoss;

    if (boss && boss.fleesAt <= now) {
      const dealt = Math.floor(((boss.maxHp - boss.hp) / boss.maxHp) * 100);

      this.pending.push({
        at: boss.fleesAt,
        text: `${boss.marker} ${boss.name} ВТІК! ${dealt}% шкоди 💀`,
      });
      this.seaBoss = null;
    }
  }

  // The killing blow gets no hit reply, only the channel's "beaten" broadcast.
  // No reply to an attack from ashore has been seen, so none is made up.
  private attackBoss(player: GamePlayer, at: number): string[] {
    const name = `@${player.login}`;
    const boss = this.seaBoss;
    const readyAt = this.attackReadyAt.get(player.login) ?? 0;

    if (!boss) {
      return [`${name}, зараз немає боса!`];
    }

    if (player.location !== GameLocation.Sea) {
      return [];
    }

    if (readyAt > at) {
      return [
        `${name}, кулдаун атаки! ${Math.ceil((readyAt - at) / 1_000)}с ⏳`,
      ];
    }

    this.attackReadyAt.set(player.login, at + ATTACK_COOLDOWN_MS);
    boss.hp = Math.max(boss.hp - ATTACK_DAMAGE, 0);
    boss.damage.set(name, (boss.damage.get(name) ?? 0) + ATTACK_DAMAGE);

    if (boss.hp > 0) {
      const left = Math.round((boss.hp / boss.maxHp) * 100);

      return [
        `⚔️ ${name} атакує ${boss.marker} на ${ATTACK_DAMAGE} шкоди! HP: ${boss.hp}/${boss.maxHp} (${left}%)`,
      ];
    }

    const top = [...boss.damage]
      .map(([login, dealt]) => `${login}: ${dealt}шк`)
      .join(' | ');
    this.seaBoss = null;

    return [
      `${boss.marker} ${boss.name} ПЕРЕМОЖЕНИЙ! 🎉 Учасники (${boss.damage.size}) отримали по 800💰! Топ: ${top}`,
    ];
  }

  private busyReply(player: GamePlayer): string | null {
    if (player.location === GameLocation.Mine) {
      return `@${player.login}, ти зараз в шахті ⛏️! Зачекай поки повернешся`;
    }

    if (player.location === GameLocation.Meadow) {
      return `@${player.login}, ти зараз в галявині! Зачекай поки повернешся`;
    }

    return null;
  }

  private lootOf(player: GamePlayer): [string, number][] {
    return player.location === GameLocation.Mine
      ? player.mineLoot
      : player.meadowLoot;
  }

  private addGoods(player: GamePlayer, loot: [string, number][]): void {
    for (const [item, quantity] of loot) {
      player.goods.set(item, (player.goods.get(item) ?? 0) + quantity);
    }
  }

  // Puts every batch due by now into the inventory, never past the trip's end.
  private mint(player: GamePlayer, now: number): void {
    const { activityStartedAt, activityEndsAt } = player;

    if (activityStartedAt === null || activityEndsAt === null) {
      return;
    }

    const minted = Math.min(now, activityEndsAt) - activityStartedAt;
    const due = Math.floor(minted / BATCH_MS);

    for (; player.batchesMinted < due; player.batchesMinted += 1) {
      this.addGoods(player, this.lootOf(player));
    }
  }

  private startActivity(
    player: GamePlayer,
    mining: boolean,
    at: number,
    minutes: number,
  ): string {
    const name = `@${player.login}`;
    const busy = this.busyReply(player);

    if (busy) return busy;
    if (player.location === GameLocation.Sea) {
      return `${name}, спочатку повернись на берег! 🚣`;
    }
    const readyAt = mining ? player.shovelReadyAt : player.sickleReadyAt;

    if (readyAt > at) {
      return mining
        ? `${name}, лопата відпочиває! Зачекай ${waitText(readyAt - at)} ⏳🪏`
        : `${name}, серп відпочиває! Зачекай ${waitText(readyAt - at)} ⏳🌿`;
    }

    player.location = mining ? GameLocation.Mine : GameLocation.Meadow;
    player.activityStartedAt = at;
    player.activityEndsAt = at + minutes * MINUTE_MS;
    player.batchesMinted = 0;

    return mining
      ? `⛏️ ${name} пішов у шахту на ${minutes} хв 🪨`
      : `🌿 ${name} пішов на галявину на ${minutes} хв 🌲`;
  }

  // Back ashore. A full trip has minted all its batches and the summary adds
  // them up; a trip cut short brings half a batch more. A trip set up without
  // a start counts as one batch.
  private endActivity(player: GamePlayer, at: number, early: boolean): string {
    const name = `@${player.login}`;
    const mine = player.location === GameLocation.Mine;
    const batch = this.lootOf(player);

    if (!early) {
      this.mint(player, at);
    }

    if (!early && player.batchesMinted === 0) {
      this.addGoods(player, batch);
      player.batchesMinted = 1;
    }

    const loot = batch.map(([item, quantity]): [string, number] => [
      item,
      early ? Math.ceil(quantity / 2) : quantity * player.batchesMinted,
    ]);
    const found = loot.map(([item, quantity]) => label(item, quantity));

    if (early) {
      this.addGoods(player, loot);
    }

    if (mine) {
      player.shovelReadyAt = at + COOLDOWN_MS;
    } else {
      player.sickleReadyAt = at + COOLDOWN_MS;
    }

    player.location = GameLocation.Shore;
    player.activityEndsAt = null;
    player.activityStartedAt = null;
    player.batchesMinted = 0;

    if (early) {
      return mine
        ? `⛏️ ${name} повернувся з шахти достроково! Отримав половину: +25💰 | ${found.join(' | ')} 🪏`
        : `🌿 ${name} повернувся з галявини достроково! Отримав половину: +33💰 | ${found.join(' | ')} 🌲`;
    }

    return mine
      ? `⛏️ ${name} повернувся з шахти! +1850💰 | 🪨камінь x9 | ${found.join(' | ')} 🪏`
      : `🌿 ${name} повернувся з галявини! +885💰 | 🪵дерево x17 | ${found.join(' | ')} 🌲`;
  }
}
