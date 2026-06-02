import { createRoot, type Root } from 'react-dom/client';

import { createShadowRootUi, type ContentScriptContext } from '#imports';

import OverlayApp from '@/src/content/overlay/OverlayApp';
import type { SessionStore } from '@/src/content/state/session-store';
import { runtimeConfig } from '@/src/shared/config/runtime';
import type { ControlSocket } from '@/src/ws/control-socket';

type MountOverlayOptions = {
  ctx: ContentScriptContext;
  store: SessionStore;
  controlSocket: ControlSocket;
};

export async function mountOverlay({
  ctx,
  store,
  controlSocket,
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
      root.render(<OverlayApp store={store} controlSocket={controlSocket} />);

      return root;
    },
    onRemove: (root?: Root) => {
      root?.unmount();
    },
  });

  ui.mount();
  return ui;
}
