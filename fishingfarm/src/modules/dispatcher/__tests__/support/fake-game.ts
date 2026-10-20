// A small model of the game for dispatcher simulations. Replies use texts
// recorded from production chat so they run through the real detectors.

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
  rodReadyAt: number;
  scoutReadyAt: number;
  toolReadyAt: number;
  activityEndsAt: number | null;
  scouted: boolean;
  // Lost replies: the game hears the command but its answer never arrives.
  silent: boolean;
};

export type GameEvent = { at: number; text: string };

const REPLY_DELAY_MS = 300;
const COOLDOWN_MS = 300_000;
const ACTIVITY_MS = 300_000;

const waitText = (ms: number): string => {
  const seconds = Math.ceil(ms / 1_000);

  return `${Math.floor(seconds / 60)}хв ${seconds % 60}с`;
};

export class FakeGame {
  private readonly players = new Map<string, GamePlayer>();
  private pending: GameEvent[] = [];

  addPlayer(login: string, state: Partial<GamePlayer> = {}): GamePlayer {
    const player: GamePlayer = {
      login,
      location: GameLocation.Shore,
      load: 0,
      capacity: 110,
      rodReadyAt: 0,
      scoutReadyAt: 0,
      toolReadyAt: 0,
      activityEndsAt: null,
      scouted: false,
      silent: false,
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
    for (const player of this.players.values()) {
      if (player.activityEndsAt !== null && player.activityEndsAt <= now) {
        this.pending.push({
          at: player.activityEndsAt,
          text:
            player.location === GameLocation.Mine
              ? `⛏️ @${player.login} повернувся з шахти! +1850💰 | 🪨камінь x9 🪏`
              : `🌿 @${player.login} повернувся з галявини! +885💰 | 🪵дерево x17 🌲`,
        });
        player.location = GameLocation.Shore;
        player.activityEndsAt = null;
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
      case 'збирати':
      case 'копати':
        return [this.startActivity(player, text === 'копати', at)];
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
      case 'профіль':
        return [
          `${name}: ★★Lv.7 Ветеран (8245/10000xp) | 👑Герцог | 🎣 Вудка Посейдона`,
        ];
      case 'інв':
        return [`🎒 ${name} (253/270): 🥕Морква x9 | 🧂Морська сіль x18`];
      default:
        return [];
    }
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

  private startActivity(
    player: GamePlayer,
    mining: boolean,
    at: number,
  ): string {
    const name = `@${player.login}`;
    const busy = this.busyReply(player);

    if (busy) return busy;
    if (player.location === GameLocation.Sea) {
      return `${name}, спочатку повернись на берег! 🚣`;
    }
    if (player.toolReadyAt > at) {
      return mining
        ? `${name}, лопата відпочиває! Зачекай ${waitText(player.toolReadyAt - at)} ⏳🪏`
        : `${name}, серп відпочиває! Зачекай ${waitText(player.toolReadyAt - at)} ⏳🌿`;
    }

    player.location = mining ? GameLocation.Mine : GameLocation.Meadow;
    player.activityEndsAt = at + ACTIVITY_MS;

    return mining
      ? `⛏️ ${name} пішов у шахту на 5 хв 🪨`
      : `🌿 ${name} пішов на галявину на 5 хв 🌲`;
  }
}
