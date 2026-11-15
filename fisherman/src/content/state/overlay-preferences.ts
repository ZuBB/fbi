import { storage } from '#imports';

import {
  parsePanelPosition,
  type PanelPosition,
} from '@/src/content/state/panel-position';

export type OverlayPreferences = {
  playerId: string | null;
  // The selected drill of each player, by player id.
  drillIds: Record<string, string>;
  collapsed: boolean;
  // Where the user dragged the panel; null keeps it in the top-right corner.
  position: PanelPosition | null;
};

export const DEFAULT_PREFERENCES: OverlayPreferences = {
  playerId: null,
  drillIds: {},
  collapsed: false,
  position: null,
};

const preferencesItem = storage.defineItem<OverlayPreferences>(
  'local:overlayPreferences',
  { fallback: DEFAULT_PREFERENCES },
);

// The panel still works without storage; it just forgets the selection.
export async function loadPreferences(): Promise<OverlayPreferences> {
  try {
    const stored = { ...DEFAULT_PREFERENCES, ...(await preferencesItem.getValue()) };
    return { ...stored, position: parsePanelPosition(stored.position) };
  } catch (error) {
    console.warn('[Fisherman] preferences unavailable', error);
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(preferences: OverlayPreferences) {
  preferencesItem.setValue(preferences).catch((error: unknown) => {
    console.warn('[Fisherman] preferences not saved', error);
  });
}
