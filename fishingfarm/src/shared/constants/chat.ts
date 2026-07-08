export const FISHING_BOT_NAME = 'homkasfishingbot';

export const isFishingBotName = (name: string | null) => {
  return name?.toLowerCase() === FISHING_BOT_NAME;
};
