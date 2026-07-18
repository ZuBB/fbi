import { getLogger, type Logger } from '@logtape/logtape';

export const createNoopLogger = (): Logger => getLogger(['fishingfarm-testing', 'noop']);
