import { BotsMessageType } from '../../../../shared/protocol/bots-message-type.js';
import type { MessageTypeDetector } from './_detector.interface.js';

const CATCH_SUMMARY_PATTERN =
  /^\d+\/\d+\s*(?:\|\s*\d+\s+(?:звич|рідк|епіч|легенд)\s*)+\|\s*💰\s*\d+$/u;

export const detectSummaryOfCatchDetector: MessageTypeDetector = {
  check: (message: string) => CATCH_SUMMARY_PATTERN.test(message),
  type: BotsMessageType.SUMMARY_OF_CATCH,
};
