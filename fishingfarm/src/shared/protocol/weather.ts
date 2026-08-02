export const WEATHER_BUFF_SOURCE = 'weather' as const;

export const WEATHER_CONDITIONS = [
  'clear',
  'rain',
  'cloudy',
  'fog',
  'snow',
  'storm',
] as const;
export type WeatherCondition = (typeof WEATHER_CONDITIONS)[number];

export const WEATHER_BUFF_TYPES = [
  'chance-to-catch',
  'rareness',
  'curse',
] as const;
export type WeatherBuffType = (typeof WEATHER_BUFF_TYPES)[number];
export type WeatherBuffs = Partial<Record<WeatherBuffType, number>>;

export type WeatherMeaningState = Record<string, unknown> & {
  condition: WeatherCondition;
  weatherBriefly: string;
  duration: number;
  effects: WeatherBuffs;
};
