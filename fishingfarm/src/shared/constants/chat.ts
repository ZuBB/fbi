// The game's channel. Every player plays there.
export const FISHING_BOT_NAME = 'homkasfishingbot';
export const FISHING_BOT_USER_ID = '1486257319';

export const isFishingBotName = (name: string | null): boolean => {
  return name?.toLowerCase() === FISHING_BOT_NAME;
};
