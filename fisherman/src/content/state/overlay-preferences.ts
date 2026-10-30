import { storage } from '#imports';

export type OverlayPreferences = {
  playerId: string | null;
  // The selected drill of each player, by player id.
  drillIds: Record<string, string>;
  collapsed: boolean;
};

export const DEFAULT_PREFERENCES: OverlayPreferences = {
  playerId: null,
  drillIds: {},
  collapsed: false,
};

const preferencesItem = storage.defineItem<OverlayPreferences>(
  'local:overlayPreferences',
  { fallback: DEFAULT_PREFERENCES },
);

// The panel still works without storage; it just forgets the selection.
export async function loadPreferences(): Promise<OverlayPreferences> {
  try {
    return { ...DEFAULT_PREFERENCES, ...(await preferencesItem.getValue()) };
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
