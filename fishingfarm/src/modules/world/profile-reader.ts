import type { ObservationsRepository } from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { PROFILE_PROGRESS_TYPES, XP_AWARD_TYPES } from './evidence.js';
import { numberField, parseMeaning, toFact } from './observed-fact.js';
import type { Fact, ProfileFact } from './world.types.js';

export type ProfileEstimate = {
  // The profile reply the estimate starts from.
  reply: ObservationRow;
  profile: ProfileFact;
  // Every award, level-up and prestige applied to the reply, oldest first.
  progress: ObservationRow[];
  // The XP the chat named since the reply, prestige or not.
  shownXp: number;
};

// The XP total each level starts at, from the replies' '(7532/10000xp)':
// Lv.7 runs up to 10000, where Lv.8 starts.
enum LevelStartXp {
  Level2 = 100,
  Level3 = 300,
  Level4 = 600,
  Level5 = 1200,
  Level6 = 2500,
  Level7 = 5000,
  Level8 = 10000,
  Level9 = 20000,
  Level10 = 50000,
}

const LEVEL_KEY = 'level';
const PRESTIGE_LEVEL_KEY = 'prestigeLevel';
const EXTENDED_PRESTIGE_LEVEL_KEY = 'extendedPrestigeLevel';
const XP_KEY = 'xp';
// '(+34xp)', '+120xp', '+3900XP (x1.3)', '| +50xp |'. A buff such as '+6%XP'
// has a percent sign in between, so it never matches.
const XP_AWARD_PATTERN = /\+(\d[\d,]*)\s*xp(?![a-z])/iu;
// 'досяг рівня 10 — Бог рибалки! 🎉', or a level bought with `!рівень`:
// 'підвищив рівень до 12! «Дослідник» | Витрачено: 💠Печерний діамантx2'
const LEVEL_UP_PATTERN = /(?:досяг рівня|підвищив рівень до) (\d+)/u;
// 'ПРЕСТИЖ 24! ★24 💸 Податок: …'
const PRESTIGE_PATTERN = /^ПРЕСТИЖ (\d+)!/u;
// 'ПОКРАЩЕНИЙ ПРЕСТИЖ 1! ⭐ | -1★ звичайного престижу | …'; the guide says
// one without a regular prestige pays in resources instead of a ★.
const EXTENDED_PRESTIGE_PATTERN = /^ПОКРАЩЕНИЙ ПРЕСТИЖ (\d+)!/u;
const STAR_TAKEN = '-1★';
const THOUSANDS_SEPARATOR = ',';
// Either prestige starts the player again from the first level with no XP.
const FIRST_LEVEL = 1;
// A jump over several levels, such as a story's +7500XP at Lv.1, names no
// level-up. Past Lv.10 levels are bought, not earned with XP.
const LEVEL_XP_THRESHOLDS = [
  0,
  LevelStartXp.Level2,
  LevelStartXp.Level3,
  LevelStartXp.Level4,
  LevelStartXp.Level5,
  LevelStartXp.Level6,
  LevelStartXp.Level7,
  LevelStartXp.Level8,
  LevelStartXp.Level9,
  LevelStartXp.Level10,
];
const LAST_XP_LEVEL = LEVEL_XP_THRESHOLDS.length;
const XP_AWARDS = new Set<string>(XP_AWARD_TYPES);

const readNumber = (text: string, pattern: RegExp): number | null => {
  const digits = text.match(pattern)?.[1]?.replaceAll(THOUSANDS_SEPARATOR, '');
  const value = Number(digits);

  return digits && Number.isSafeInteger(value) ? value : null;
};

// The level an XP total reaches, never below the known one.
const levelFor = (profile: ProfileFact, xp: number): number => {
  if (profile.level >= LAST_XP_LEVEL) {
    return profile.level;
  }

  const reached = LEVEL_XP_THRESHOLDS.filter((from) => xp >= from).length;

  return Math.max(profile.level, reached);
};

const readExtendedPrestige = (
  profile: ProfileFact,
  text: string,
): ProfileFact => {
  const extendedPrestigeLevel = readNumber(text, EXTENDED_PRESTIGE_PATTERN);

  if (extendedPrestigeLevel === null) {
    return profile;
  }

  return {
    level: FIRST_LEVEL,
    prestigeLevel: text.includes(STAR_TAKEN)
      ? Math.max(0, profile.prestigeLevel - 1)
      : profile.prestigeLevel,
    extendedPrestigeLevel,
    xp: 0,
  };
};

const readAward = (row: ObservationRow): number | null =>
  row.type !== null && XP_AWARDS.has(row.type)
    ? readNumber(row.text, XP_AWARD_PATTERN)
    : null;

// One message's change to the profile. One it cannot read changes nothing.
const applyProgress = (
  profile: ProfileFact,
  row: ObservationRow,
): ProfileFact => {
  if (row.type === BotsMessageType.PRESTIGE_BUMP) {
    const prestigeLevel = readNumber(row.text, PRESTIGE_PATTERN);

    return prestigeLevel === null
      ? profile
      : { ...profile, prestigeLevel, level: FIRST_LEVEL, xp: 0 };
  }

  if (row.type === BotsMessageType.EXTENDED_PRESTIGE_BUMP) {
    return readExtendedPrestige(profile, row.text);
  }

  if (row.type === BotsMessageType.PLAYER_LEVELED_UP) {
    const level = readNumber(row.text, LEVEL_UP_PATTERN);

    return level === null ? profile : { ...profile, level };
  }

  const award = readAward(row);

  if (award === null || profile.xp === null) {
    return profile;
  }

  const xp = profile.xp + award;

  return { ...profile, xp, level: levelFor(profile, xp) };
};

// The levels and XP a profile reply's meaning holds; null without a level.
export const readProfileMeaning = (meaning: unknown): ProfileFact | null => {
  const level = numberField(meaning, LEVEL_KEY);

  if (level === null) {
    return null;
  }

  return {
    level,
    prestigeLevel: numberField(meaning, PRESTIGE_LEVEL_KEY) ?? 0,
    extendedPrestigeLevel:
      numberField(meaning, EXTENDED_PRESTIGE_LEVEL_KEY) ?? 0,
    xp: numberField(meaning, XP_KEY),
  };
};

// The latest profile reply, carried forward by every XP award, level-up and
// prestige seen since. XP is a running total: a level-up does not reset it,
// either prestige does. With `before`, only what occurred before that time counts,
// which is what the world believed just before a newer reply.
export const estimateProfile = (
  observations: ObservationsRepository,
  playerId: string,
  before?: string,
): ProfileEstimate | null => {
  const types = [BotsMessageType.PROFILE];
  const reply =
    before === undefined
      ? observations.latest(playerId, types)
      : observations.latestBefore(playerId, types, before);
  const replied = reply ? readProfileMeaning(parseMeaning(reply)) : null;

  if (!reply || !replied) {
    return null;
  }

  const progress = observations.playerEvidenceBetween({
    playerId,
    occurredAfter: reply.occurred_at,
    occurredBefore: before,
    types: PROFILE_PROGRESS_TYPES,
  });

  return {
    reply,
    profile: progress.reduce(applyProgress, replied),
    progress,
    shownXp: progress.reduce((sum, row) => sum + (readAward(row) ?? 0), 0),
  };
};

// The profile as the world believes it now, so the XP grows with each catch.
// Rewards that do not show their XP are only caught up by the next reply. The
// fact points at the newest message that went into it.
export const readProfile = (
  observations: ObservationsRepository,
  playerId: string,
): Fact<ProfileFact> | null => {
  const estimate = estimateProfile(observations, playerId);

  return estimate
    ? toFact(estimate.progress.at(-1) ?? estimate.reply, estimate.profile)
    : null;
};
