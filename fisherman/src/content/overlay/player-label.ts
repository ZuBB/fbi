import type { PlayerDrillsView } from '@/src/shared/protocol/drills';

const EXTENDED_PRESTIGE_MARK = '✦';
const PRESTIGE_MARK = '★';
// Before the bot has seen where the player is, the snapshot's location is null.
const UNKNOWN_LOCATION = 'unknown';

function getProfileParts(profile: NonNullable<PlayerDrillsView['profile']>) {
  const parts: string[] = [];
  // Like the game, a mark is left out below its first level.
  if (profile.extendedPrestigeLevel > 0) {
    parts.push(`${EXTENDED_PRESTIGE_MARK}${profile.extendedPrestigeLevel}`);
  }
  if (profile.prestigeLevel > 0) parts.push(`${PRESTIGE_MARK}${profile.prestigeLevel}`);
  parts.push(`Lv.${profile.level}`);
  if (profile.xp !== null) parts.push(`(${profile.xp}XP)`);
  return parts;
}

// '[1] gazdazubb ✦1 ★24 Lv.7 (9228XP) <shore>'; the index counts from 1.
// The location is the backend's own name for it: sea, shore, mine or meadow.
export function getPlayerOptionLabel(player: PlayerDrillsView, index: number) {
  const parts = [`[${index + 1}]`, player.login];
  if (player.profile) parts.push(...getProfileParts(player.profile));
  parts.push(`<${player.location ?? UNKNOWN_LOCATION}>`);
  return parts.join(' ');
}
