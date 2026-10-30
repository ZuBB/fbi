import { createRoot, type Root } from 'react-dom/client';

import { createShadowRootUi, type ContentScriptContext } from '#imports';

import type { OverlayActions } from '@/src/content/overlay/overlay-actions';
import OverlayApp from '@/src/content/overlay/OverlayApp';
import type { SessionStore } from '@/src/content/state/session-store';
import { runtimeConfig } from '@/src/shared/config/runtime';

type MountOverlayOptions = {
  ctx: ContentScriptContext;
  store: SessionStore;
  actions: OverlayActions;
};

export async function mountOverlay({
  ctx,
  store,
  actions,
}: MountOverlayOptions) {
  const ui = await createShadowRootUi(ctx, {
    name: runtimeConfig.dashboard.overlayName,
    position: 'inline',
    anchor: 'body',
    onMount: (container) => {
      const rootElement = document.createElement('div');
      rootElement.id = 'fisherman-overlay-root';
      container.append(rootElement);

      const root = createRoot(rootElement);
      root.render(<OverlayApp store={store} actions={actions} />);

      return root;
    },
    onRemove: (root?: Root) => {
      root?.unmount();
    },
  });

  ui.mount();
  return ui;
}
