import { getLogger, type Logger } from '@logtape/logtape';

const FISHINGFARM_TESTING_VALUE = 'fishingfarm-testing';
const NOOP_VALUE = 'noop';

export const createNoopLogger = (): Logger =>
  getLogger([FISHINGFARM_TESTING_VALUE, NOOP_VALUE]);
