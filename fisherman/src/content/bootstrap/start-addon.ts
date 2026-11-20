import type { ContentScriptContext } from '#imports';

import {
  captureStreamFrame,
  type StreamFrame,
} from '@/src/content/capture/stream-frame';
import {
  describeDrillRequest,
  getPlayerLogin,
} from '@/src/content/overlay/drill-controls';
import { mountOverlay } from '@/src/content/overlay/mount-overlay';
import {
  loadPreferences,
  savePreferences,
} from '@/src/content/state/overlay-preferences';
import { createSessionStore } from '@/src/content/state/session-store';
import { ControlSocket } from '@/src/ws/control-socket';

export async function startAddon(ctx: ContentScriptContext) {
  const store = createSessionStore({
    controlConnection: 'idle',
    botState: 'disabled',
    preferences: await loadPreferences(),
  });
  // Labels of drill requests still waiting for their drills.result.
  const drillRequests = new Map<string, string>();
  const controlSocket = new ControlSocket();
  // The bot asks for a frame of the stream, say 20 s after a sea boss appears.
  const sendStreamFrame = (requestId: string, label: string) => {
    let frame: StreamFrame;
    try {
      frame = captureStreamFrame();
    } catch (error) {
      frame = { ok: false, error: String(error), details: {} };
    }
    controlSocket.sendCommand({ type: 'screenshot.result', requestId, ...frame });
    if (frame.ok) {
      store.pushLog('info', `Frame taken: ${label} (${frame.details.width}×${frame.details.height})`);
    } else {
      store.pushLog('warn', `Frame failed: ${label}: ${frame.error}`);
    }
  };
  controlSocket.onConnectionStateChange((controlConnection) => {
    store.patch({ controlConnection });
  });
  controlSocket.onMessage((event) => {
    if (event.type === 'bot.state') store.patch({ botState: event.state });
    if (event.type === 'bot.log') store.pushLog(event.level, event.message);
    if (event.type === 'drills.snapshot') store.patch({ drills: event.snapshot });
    if (event.type === 'screenshot.capture') sendStreamFrame(event.requestId, event.label);
    if (event.type === 'drills.result') {
      // Manual chat commands also answer with drills.result; their bot.log covers them.
      const label = drillRequests.get(event.requestId);
      if (!label) return;
      drillRequests.delete(event.requestId);
      store.pushLog(
        event.ok ? 'info' : 'warn',
        event.ok ? `${label}: accepted` : `${label}: ${event.error}`,
      );
    }
  });

  store.pushLog('info', 'Starting overlay');
  const ui = await mountOverlay({
    ctx,
    store,
    actions: {
      sendCommand: (command, playerId) => {
        const target = playerId
          ? ` as ${getPlayerLogin(store.getSnapshot().drills, playerId)}`
          : '';
        const result = controlSocket.sendCommand({
          type: 'chat.command',
          command,
          playerId,
        });
        store.pushLog(
          result === 'sent' ? 'info' : 'warn',
          result === 'sent'
            ? `Sent${target}: ${command}`
            : `Socket unavailable; queued${target}: ${command}`,
        );
      },
      controlDrill: (action, playerId, drillId) => {
        const requestId = crypto.randomUUID();
        const label = describeDrillRequest(
          store.getSnapshot().drills,
          action,
          playerId,
          drillId,
        );
        drillRequests.set(requestId, label);
        const result = controlSocket.sendCommand({
          type: action === 'start' ? 'drills.start' : 'drills.stop',
          requestId,
          drillId,
          playerId,
        });
        if (result === 'queued') store.pushLog('warn', `Socket unavailable; queued: ${label}`);
      },
      updatePreferences: (patch) => {
        const preferences = { ...store.getSnapshot().preferences, ...patch };
        store.patch({ preferences });
        savePreferences(preferences);
      },
    },
  });
  ctx.onInvalidated(() => {
    controlSocket.dispose();
    ui.remove();
  });
  controlSocket.connect();
}
