import type { CommandDefinition } from './command-definition.js';

export enum FillerCommands {
  FILLER = 'filler',
}

export const FILLER_COMMANDS = [
  "На безриб'ї і рак риба",
  'Рибальське щастя — як погода у квітні',
  'О, диви, в мене клюнуло.',
  'Робота – це спосіб не нудьгувати між рибалками.',
  'Черв’яків багато не буває',
  'Поки риба у воді, вона ще не спіймана',
  'Чим довші руки у рибалки, тим менше віри його розповіді.',
  'Який ти рибалка в 21-му столітті, якщо не володієш «Фотошопом»?',
  'Найбільшими з пійманих риб завжди бувають ті, що зірвалися з гачка.',
  "П'яні рибалки вночі зловили русалку. На ранок виявилося, що це був сом, і всім стало соромно.",
  'То де ти кажеш що зловив цю рибу?',
  'На шо ловите?',
  'Хлопці, щось клює?',
  'Щось зловили?',
] as const;

export const selectFillerCommand = (
  random: () => number = Math.random,
): string => {
  const index = Math.floor(random() * FILLER_COMMANDS.length);
  return FILLER_COMMANDS[Math.min(index, FILLER_COMMANDS.length - 1)];
};

export const commands: Record<FillerCommands, CommandDefinition> = {
  [FillerCommands.FILLER]: {
    id: FillerCommands.FILLER,
    get text(): string {
      return selectFillerCommand();
    },
    cooldownSeconds: 0,
  },
};
