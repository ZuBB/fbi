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

export const POTION_IDS: Readonly<Record<PotionName, string>> = {
  [PotionName.LuckPotion]: 'luck-potion',
  [PotionName.StrengthPotion]: 'strength-potion',
  [PotionName.SpeedPotion]: 'speed-potion',
  [PotionName.RareElixir]: 'rare-elixir',
};

export const MEAL_IDS: Readonly<Record<MealName, string>> = {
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

const RECIPE_IDS: Readonly<Record<RecipeName, string>> = {
  ...POTION_IDS,
  ...MEAL_IDS,
};

export const recipeId = (name: string): string | undefined =>
  RECIPE_IDS[name as RecipeName];
