import type { BadCatchVariant } from '../../../shared/protocol/bad-catch.js';

type KnownVariant = Exclude<BadCatchVariant, 'unknown'>;

// Bad catches as recorded in chat.log, July to November 2026.
const TEMPLATES: Record<KnownVariant, (login: string) => string> = {
  spirit: (login) =>
    `🎣💀 @${login} відкрив склянку зі злим духом! Дух розлютився — мут 10 хв! 😱`,
  jellyfish: (login) =>
    `🎣💀 @${login} спіймав медузу-електрика! Вдарило струмом — мут 5 хв! ⚡🪼`,
  chest: (login) =>
    `🎣💀 @${login} знайшов скриню на дні... краще б не відкривав! Мут 3 хв! 📦😈`,
  'water-hand': (login) =>
    `🎣💀 @${login} з води вилізла рука водяника! Мут 2 хв! 🧟💀`,
  urchin: (login) =>
    `🎣💀 @${login} наступив на морського їжака! Мут 1.5 хв! 🦔😵`,
  'toxic-algae': (login) =>
    `🎣💀 @${login} зачепив токсичну водорість! Мут 1 хв! ☣️🤢`,
  anchor: (login) =>
    `🎣💀 @${login} витягнув проклятий якір! Вудка зламалась — кулдаун рибалки x2! ⚓💀`,
  mermaid: (login) =>
    `🎣💀 @${login} побачив прокляту русалку! Вона заколдувала вудку — кулдаун x2! 🧜‍♀️🔮`,
  phone: (login) =>
    `🎣💀 @${login} витягнув чийсь телефон... він задзвонив і злякав всю рибу! Кулдаун x2! 📱😱`,
};

export const MUTE_VARIANTS: KnownVariant[] = [
  'spirit',
  'jellyfish',
  'chest',
  'water-hand',
  'urchin',
  'toxic-algae',
];
export const COOLDOWN_PENALTY_VARIANTS: KnownVariant[] = [
  'anchor',
  'mermaid',
  'phone',
];

export const badCatchLine = (variant: KnownVariant, login: string): string =>
  TEMPLATES[variant](login);
