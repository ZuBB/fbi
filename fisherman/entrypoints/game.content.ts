import '@/src/content/overlay/overlay.css';

import { startAddon } from '@/src/content/bootstrap/start-addon';
import { gameMatches } from '@/src/shared/config/runtime';

export default defineContentScript({
  matches: gameMatches,
  cssInjectionMode: 'ui',
  async main(ctx) {
    await startAddon(ctx);
  },
});
