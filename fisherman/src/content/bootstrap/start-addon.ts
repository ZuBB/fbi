import type { ContentScriptContext } from '#imports';

import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import { createSessionStore } from '@/src/content/state/session-store';
import { ControlSocket } from '@/src/ws/control-socket';

export async function startAddon(ctx: ContentScriptContext) {
  const store = createSessionStore({
    controlConnection: 'idle',
    botState: 'disabled',
  });
  const controlSocket = new ControlSocket();
  controlSocket.onConnectionStateChange((controlConnection) => {
    store.patch({ controlConnection });
  });
  controlSocket.onMessage((event) => {
    if (event.type === 'bot.state') store.patch({ botState: event.state });
    if (event.type === 'bot.log') store.pushLog(event.level, event.message);
    if (event.type === 'scheduler.next-command') {
      store.patch({
        nextCommand: event.command,
        nextCommandSendAt: event.sendAt,
      });
    }
  });

  store.pushLog('info', 'Starting overlay');
  const ui = await mountOverlay({
    ctx,
    store,
    sendCommand: (command) => {
      const result = controlSocket.sendCommand({ type: 'chat.command', command });
      store.pushLog(
        result === 'sent' ? 'info' : 'warn',
        result === 'sent'
          ? `Sent to fishingfarm: ${command}`
          : `Socket unavailable; queued: ${command}`,
      );
    },
  });
  ctx.onInvalidated(() => {
    controlSocket.dispose();
    ui.remove();
  });
  controlSocket.connect();
}
