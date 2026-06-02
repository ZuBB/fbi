import { socketOptions } from './socket.config';

export const dashboardConfig = {
  socket: {
    url: 'ws://127.0.0.1:8082/control',
    ...socketOptions,
  },

  overlayName: 'fisherman-overlay',
};