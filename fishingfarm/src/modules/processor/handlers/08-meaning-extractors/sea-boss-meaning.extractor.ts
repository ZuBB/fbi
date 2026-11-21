import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { StateMeaning } from '../../../../shared/protocol/chat.js';
import {
  SEA_BOSS_KINDS,
  type SeaBossAppearedState,
  type SeaBossAttacker,
  type SeaBossDefeatedState,
  type SeaBossFledState,
  type SeaBossHitState,
} from '../../../../shared/protocol/sea-boss.js';

// The marker is split off before this runs; the name comes first.
const APPEARED_NAME_PATTERN = /^(.+?) АТАКУЄ!/u;
const APPEARED_HP_PATTERN = /HP: (\d+)/u;
const APPEARED_MINUTES_PATTERN = /У вас (\d+) хвилин/u;
// 'атакує 🐙 на 370 шкоди! HP: 3130/3500 (89%)'
const HIT_PATTERN =
  /атакує (.+?) на (\d+) шкоди! HP: (\d+)\/(\d+)(?: \((\d+)%\))?/u;
const DEFEATED_NAME_PATTERN = /^(.+?) ПЕРЕМОЖЕНИЙ!/u;
const PARTICIPANTS_PATTERN = /Учасники \((\d+)\)/u;
const REWARD_EACH_PATTERN = /отримали по (\d+)/u;
const TOP_MARKER = 'Топ:';
const TOP_ATTACKER_PATTERN = /@([^\s:]+):\s*(\d+)\s*шк/gu;
const FLED_NAME_PATTERN = /^(.+?) ВТІК!/u;
const DAMAGE_PERCENT_PATTERN = /ВТІК! (\d+)% шкоди/u;
// 'Нагорода 1 бійцям (5+ ударів)'
const REWARDED_PATTERN = /Нагорода (\d+) бійцям \((\d+)\+ ударів\)/u;
// 'Штраф 1 ледарям (-1666💰)'
const PENALIZED_PATTERN = /Штраф (\d+) ледарям \(-(\d+)/u;

const toNumber = (raw: string | undefined): number | null => {
  if (raw === undefined) return null;

  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
};

// A line that still carries its marker, as raw chat logs do, names the same
// boss.
const toName = (raw: string): string => {
  const trimmed = raw.trim();
  const kind = SEA_BOSS_KINDS.find((candidate) =>
    trimmed.startsWith(`${candidate.marker} `),
  );

  return kind ? trimmed.slice(kind.marker.length).trim() : trimmed;
};

const toTopAttackers = (message: string): SeaBossAttacker[] => {
  const topIndex = message.indexOf(TOP_MARKER);
  if (topIndex < 0) return [];

  return [...message.slice(topIndex).matchAll(TOP_ATTACKER_PATTERN)].map(
    (match) => ({
      login: (match[1] ?? '').toLowerCase(),
      damage: Number(match[2]),
    }),
  );
};

export const extractSeaBossAppearedMeaning = (
  message: string,
): StateMeaning | null => {
  const name = message.match(APPEARED_NAME_PATTERN)?.[1];
  if (!name) return null;

  const state: SeaBossAppearedState = {
    name: toName(name),
    hp: toNumber(message.match(APPEARED_HP_PATTERN)?.[1]),
    minutes: toNumber(message.match(APPEARED_MINUTES_PATTERN)?.[1]),
  };

  return { objectType: BotsMessageType.SEA_MONSTER, state };
};

export const extractSeaBossHitMeaning = (
  message: string,
): StateMeaning | null => {
  const match = message.match(HIT_PATTERN);
  if (!match) return null;

  const state: SeaBossHitState = {
    marker: match[1]?.trim() || null,
    damage: Number(match[2]),
    hpLeft: Number(match[3]),
    hpMax: Number(match[4]),
    percentLeft: toNumber(match[5]),
  };

  return { objectType: BotsMessageType.SEA_MONSTER_TOOK_HIT, state };
};

export const extractSeaBossDefeatedMeaning = (
  message: string,
): StateMeaning | null => {
  const name = message.match(DEFEATED_NAME_PATTERN)?.[1];
  if (!name) return null;

  const state: SeaBossDefeatedState = {
    name: toName(name),
    participants: toNumber(message.match(PARTICIPANTS_PATTERN)?.[1]),
    rewardEach: toNumber(message.match(REWARD_EACH_PATTERN)?.[1]),
    top: toTopAttackers(message),
  };

  return { objectType: BotsMessageType.SEA_MONSTER_DEFEATED, state };
};

export const extractSeaBossFledMeaning = (
  message: string,
): StateMeaning | null => {
  const name = message.match(FLED_NAME_PATTERN)?.[1];
  if (!name) return null;

  const rewarded = message.match(REWARDED_PATTERN);
  const penalized = message.match(PENALIZED_PATTERN);
  const state: SeaBossFledState = {
    name: toName(name),
    damagePercent: toNumber(message.match(DAMAGE_PERCENT_PATTERN)?.[1]),
    rewardedFighters: toNumber(rewarded?.[1]),
    minHits: toNumber(rewarded?.[2]),
    penalizedIdlers: toNumber(penalized?.[1]),
    idlerPenalty: toNumber(penalized?.[2]),
  };

  return { objectType: BotsMessageType.SEA_MONSTER_FLED, state };
};
