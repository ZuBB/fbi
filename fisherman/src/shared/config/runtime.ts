import { chatConfig as chat } from './chat.config';
import { dashboardConfig as dashboard } from './dashboard.config';

export const gameMatches = ['https://www.twitch.tv/homkasfishingbot'];

export const runtimeConfig = {
  chat,
  dashboard,
} as const;
