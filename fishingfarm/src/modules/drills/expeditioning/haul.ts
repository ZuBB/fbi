import { ResourcesCommands } from '../../../shared/protocol/commands/resources.js';
import type {
  ExpeditionState,
  Fact,
  LevelGoods,
} from '../../world/world.types.js';
import { command, type Step } from '../drill.js';
import { haulSaleFor } from './goods.js';
import { offeredOf, type ExpeditioningMemory } from './memory.js';

// Right after a harvest, the goods it brought that the level ahead does not
// need go to the market, one good at a time. What the level needs stays,
// leftovers too: a later level or the extended prestige may want them. The
// world forgets the harvest once the level changes, so a level-up, or a
// restart after one, never sells those leftovers.
export const haulSaleStep = (input: {
  memory: ExpeditioningMemory;
  state: ExpeditionState;
  reply: Fact<LevelGoods>;
  note: string;
}): Step | null => {
  const { memory, state, reply, note } = input;

  if (!state.collectedAt) {
    return null;
  }

  const offered = offeredOf(memory, state.collectedAt.toISOString());
  const sale = haulSaleFor(state.loot, reply.value, [
    ...offered,
    ...memory.refusedSales,
  ]);

  return sale
    ? command(
        {
          command: ResourcesCommands.Sell,
          args: [sale.name, String(sale.quantity)],
        },
        `Sell ${sale.quantity} ${sale.name} from the haul: level ${reply.value.level} does not need it${note}`,
      )
    : null;
};
