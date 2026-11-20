import type { DrillAction } from '@/src/content/overlay/drill-controls';
import type { OverlayPreferences } from '@/src/content/state/overlay-preferences';

// Everything the panel can ask of the add-on; wired up in start-addon.
export type OverlayActions = {
  // Without a player the bot uses its default one.
  sendCommand: (command: string, playerId?: string) => void;
  // Options only when starting a drill that takes them, such as Expeditioning.
  controlDrill: (
    action: DrillAction,
    playerId: string,
    drillId: string,
    options?: unknown,
  ) => void;
  updatePreferences: (patch: Partial<OverlayPreferences>) => void;
};
