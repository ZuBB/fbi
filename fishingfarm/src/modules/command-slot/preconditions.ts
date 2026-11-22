import { BankCommands } from '../../shared/protocol/commands/bank.js';
import { commands } from '../../shared/protocol/commands/commands.js';
import type { Commands } from '../../shared/protocol/commands/commands.js';
import { ExpeditionCommands } from '../../shared/protocol/commands/expedition.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ResourcesCommands } from '../../shared/protocol/commands/resources.js';
import { SocialCommands } from '../../shared/protocol/commands/social.js';
import { CurrentLocation } from '../../shared/protocol/current-location.js';
import { DrillKind } from '../drills/drill.js';
import type { PlayerWorld } from '../world/world.types.js';

type Precondition = (world: PlayerWorld) => boolean;

const isAt =
  (...places: CurrentLocation[]): Precondition =>
  (world: PlayerWorld): boolean =>
    world.location !== null && places.includes(world.location.value);

// The game refuses every return while a sea boss is up ("Не можна
// повернутись поки бос активний!"), and a refusal is asked again at once, so
// a drill would repeat it every few seconds. Startup waits here too.
const canReturn = (world: PlayerWorld): boolean =>
  isAt(CurrentLocation.Sea)(world) &&
  (world.shared.seaBoss === null ||
    world.shared.seaBoss.value.endedAt !== null);

// What may be sent where. Commands that are not listed have no precondition:
// the startup sail probes every location, and queries work anywhere.
export const PRECONDITIONS: Partial<Record<Commands, Precondition>> = {
  [FishingCommands.RETURN]: canReturn,
  [FishingCommands.FISHING]: isAt(CurrentLocation.Sea, CurrentLocation.Shore),
  // "не можна покращувати човен у морі! Спочатку !повернутись"
  [FishingCommands.BOAT_UPGRADE]: isAt(CurrentLocation.Shore),
  // "банк працює тільки на березі!"
  [BankCommands.STATUS]: isAt(CurrentLocation.Shore),
  [BankCommands.DEPOSIT]: isAt(CurrentLocation.Shore),
  [BankCommands.WITHDRAW]: isAt(CurrentLocation.Shore),
  // Launching only; collecting works anywhere.
  [ExpeditionCommands.LAUNCH]: isAt(CurrentLocation.Shore),
  [ResourcesCommands.Gather]: isAt(CurrentLocation.Shore),
  [ResourcesCommands.Dig]: isAt(CurrentLocation.Shore),
  [ResourcesCommands.Stop]: isAt(CurrentLocation.Mine, CurrentLocation.Meadow),
  [SocialCommands.RELOCATE]: isAt(CurrentLocation.Sea),
  // Raid and sea bosses are fought from the boat; no reply from ashore has
  // been seen.
  [SocialCommands.ATTACK]: isAt(CurrentLocation.Sea),
};

// Only the startup and blocking runs move the avatar. Background runs may
// query and relocate, which keeps the player at sea.
// ...unless the run currently claims the avatar; see
// `Drill.claimsAvatar`.
export const commandAllowed = (
  kind: DrillKind,
  command: Commands,
  world: PlayerWorld,
  claimsAvatar = false,
): boolean => {
  if (
    kind === DrillKind.Nonblocking &&
    commands[command].body &&
    !claimsAvatar
  ) {
    return false;
  }

  return PRECONDITIONS[command]?.(world) ?? true;
};
