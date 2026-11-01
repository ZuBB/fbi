// The marker each sea boss's broadcasts start with.
export const SEA_MONSTER_MARKERS = [
  '🐉', // Морський Змій
  '🦑', // Кракен
  '🐙', // Гігантський Восьминіг
  '🦈', // Акула-Мегалодон
];

export const isSeaMonsterMarker = (messageType: string | null): boolean =>
  messageType !== null && SEA_MONSTER_MARKERS.includes(messageType);
