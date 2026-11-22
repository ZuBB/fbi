import { MILLISECONDS_PER_MINUTE } from '../../../shared/constants/time.js';
import type {
  Fact,
  LevelGoods,
  PlayerWorld,
  ProfileFact,
} from '../../world/world.types.js';
import { describeNeeds, heldBy } from './goods.js';
import { later, voidedNote, type ExpeditioningMemory } from './memory.js';

// A `рівень` reply is asked again after this: XP comes in all the time, and a
// long inventory lists only icons, so the reply is the surest count.
const LEVEL_RECHECK_MINUTES = 60;
export const LEVEL_RECHECK_MS = LEVEL_RECHECK_MINUTES * MILLISECONDS_PER_MINUTE;
// A reply naming goods the catalog did not know is asked again sooner: the
// catalog is synced at every bot start.
const UNREAD_RECHECK_MINUTES = 15;
export const UNREAD_RECHECK_MS =
  UNREAD_RECHECK_MINUTES * MILLISECONDS_PER_MINUTE;
const LIST_SEPARATOR = ', ';

// How long a reply is trusted: an hour, or 15 minutes while it names goods
// the catalog did not know.
const recheckOf = (reply: Fact<LevelGoods>): number =>
  reply.value.unread.length > 0 ? UNREAD_RECHECK_MS : LEVEL_RECHECK_MS;

// The latest `рівень` reply, while it is about a level still ahead and young
// enough to trust.
export const freshReply = (
  world: PlayerWorld,
  profile: ProfileFact,
  now: Date,
): Fact<LevelGoods> | null => {
  const reply = world.levelGoods;

  return reply &&
    reply.value.level > profile.level &&
    later(reply.observedAt, recheckOf(reply)) > now
    ? reply
    : null;
};

// '; level 11: 💎Кристал Джунглів 2/3', what the catalog did not know, and
// any lost haul.
export const noteOf = (
  world: PlayerWorld,
  memory: ExpeditioningMemory,
  reply: Fact<LevelGoods> | null,
): string => {
  if (!reply) {
    return voidedNote(memory);
  }

  const { level, need, unread } = reply.value;
  const known = describeNeeds(need, heldBy(reply, world.inventory));
  const unknown =
    unread.length > 0
      ? `not in the catalog: ${unread.join(LIST_SEPARATOR)}`
      : '';
  const goods = [known, unknown].filter(Boolean).join(LIST_SEPARATOR);

  return `; level ${level}: ${goods}${voidedNote(memory)}`;
};
