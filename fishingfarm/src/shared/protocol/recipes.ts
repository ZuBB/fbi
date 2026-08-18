export enum PotionName {
  LuckPotion = 'Зілля удачі',
  StrengthPotion = 'Зілля сили',
  SpeedPotion = 'Зілля швидкості',
  RareElixir = 'Рідкісний еліксир',
}

export enum MealName {
  CarrotSoup = 'Морквяний суп',
  MushroomSoup = 'Грибна юшка',
  VegetableSalad = 'Овочевий салат',
  SpicySnack = 'Гостра закуска',
  PumpkinPie = 'Гарбузовий пиріг',
}

export type RecipeName = PotionName | MealName;

export type RecipeId =
  | 'luck-potion'
  | 'strength-potion'
  | 'speed-potion'
  | 'rare-elixir'
  | 'carrot-soup'
  | 'mushroom-soup'
  | 'vegetable-salad'
  | 'spicy-snack'
  | 'pumpkin-pie';

const FOUR_HOURS = 4;
const FIVE_HOURS = 5;
const SIX_HOURS = 6;
const EIGHT_HOURS = 8;

export const POTION_IDS: Readonly<Record<PotionName, RecipeId>> = {
  [PotionName.LuckPotion]: 'luck-potion',
  [PotionName.StrengthPotion]: 'strength-potion',
  [PotionName.SpeedPotion]: 'speed-potion',
  [PotionName.RareElixir]: 'rare-elixir',
};

export const MEAL_IDS: Readonly<Record<MealName, RecipeId>> = {
  [MealName.CarrotSoup]: 'carrot-soup',
  [MealName.MushroomSoup]: 'mushroom-soup',
  [MealName.VegetableSalad]: 'vegetable-salad',
  [MealName.SpicySnack]: 'spicy-snack',
  [MealName.PumpkinPie]: 'pumpkin-pie',
};

export const RECIPE_NAMES: readonly RecipeName[] = [
  ...Object.values(PotionName),
  ...Object.values(MealName),
];

const RECIPE_IDS: Readonly<Record<RecipeName, RecipeId>> = {
  ...POTION_IDS,
  ...MEAL_IDS,
};

export const RECIPE_DURATION_HOURS: Readonly<Record<RecipeId, number>> = {
  'carrot-soup': FOUR_HOURS,
  'mushroom-soup': FOUR_HOURS,
  'vegetable-salad': FOUR_HOURS,
  'spicy-snack': FIVE_HOURS,
  'pumpkin-pie': SIX_HOURS,
  'luck-potion': FIVE_HOURS,
  'strength-potion': FIVE_HOURS,
  'speed-potion': FIVE_HOURS,
  'rare-elixir': EIGHT_HOURS,
};

export const isRecipeId = (value: string): value is RecipeId =>
  Object.hasOwn(RECIPE_DURATION_HOURS, value);

export const recipeId = (name: string): RecipeId | undefined =>
  RECIPE_IDS[name as RecipeName];
