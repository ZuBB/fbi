import type { StatesRepository } from '../../../../../infra/db/index.js';
import type { MessageEventEnvelope } from '../../../../../shared/protocol/chat.js';

export type StateWriterContext = {
  data: MessageEventEnvelope;
  statesRepository: StatesRepository;
};

export interface StateWriter {
  name: string;
  write(context: StateWriterContext): Promise<boolean>;
}
