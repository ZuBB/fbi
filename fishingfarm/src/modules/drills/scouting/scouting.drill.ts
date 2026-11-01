import { SocialCommands } from '../../../shared/protocol/commands/social.js';
import { ResultReason } from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  type PlayerWorld,
  type ScoutCandidate,
} from '../../world/world.types.js';
import { command, DrillKind, wait, type Drill } from '../drill.js';
import { decideLocationMovement } from './relocation-policy.js';

type ScoutingMemory = { relocatedTo?: string };

// Give the current fishing command time to land before moving.
const RELOCATION_DELAY_MS = 20_000;

const relocationTarget = (
  world: PlayerWorld,
  memory: ScoutingMemory,
  now: Date,
): ScoutCandidate | null => {
  const candidate = world.scoutCandidate;

  if (
    !candidate ||
    candidate.id === memory.relocatedTo ||
    candidate.expiresAt <= now ||
    world.location?.value !== CurrentLocation.Sea
  ) {
    return null;
  }

  return decideLocationMovement(
    world.activeSpot,
    candidate.buffs,
    now,
    world.locationCooldownCap,
  ).shouldMove
    ? candidate
    : null;
};

export const scoutingDrill: Drill<ScoutingMemory> = {
  id: 'scouting',
  name: 'Scouting',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: {},

  // Candidates are reconsidered on every step, so a location change or
  // expiry needs no special handling.
  loop: ({ world, memory, now }) => {
    const candidate = relocationTarget(world, memory, now);

    if (candidate) {
      const relocateAt = new Date(
        candidate.observedAt.getTime() + RELOCATION_DELAY_MS,
      );

      if (relocateAt > now) {
        return wait(`Moving to ${candidate.name} soon`, relocateAt);
      }

      return command(
        { command: SocialCommands.RELOCATE, candidateId: candidate.id },
        `Move to ${candidate.name}`,
      );
    }

    if (world.cooldowns.scout > now) {
      return wait('Scout cooldown', world.cooldowns.scout);
    }

    return command(SocialCommands.SCOUT, 'Scout');
  },

  onResult: (memory, result) => {
    const answered = result.ok || result.reason === ResultReason.Refused;

    if (result.command !== SocialCommands.RELOCATE || !answered) {
      return memory;
    }

    return { relocatedTo: result.request.candidateId };
  },
};
