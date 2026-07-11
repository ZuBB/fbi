import { socketOptions } from './socket.config';

const controlSocketUrl = import.meta.env.WXT_CONTROL_WS_URL;

if (!controlSocketUrl) {
  throw new Error('WXT_CONTROL_WS_URL must be configured for the addon build.');
}

export const dashboardConfig = {
  socket: {
    url: controlSocketUrl,
    ...socketOptions,
  },

  overlayName: 'fisherman-overlay',
};
