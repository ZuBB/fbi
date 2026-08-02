import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const CHAT_LOG_VALUE = 'chat.log';
const UTF8_VALUE = 'utf8';
const A_VALUE = 'a';

import {
  formatWarsawTimestamp,
  getRunLogDirectoryName,
  runtimeConfig,
} from '../../../shared/index.js';
import type { MessageEvent } from '../chatter-types.js';

export const getObservedAt = (
  event: MessageEvent,
  fallbackMs = Date.now(),
): Date => {
  const raw = event.tags.tmiSentTs ?? event.tags['tmi-sent-ts'];
  const timestamp =
    typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN;
  return new Date(Number.isFinite(timestamp) ? timestamp : fallbackMs);
};

export const formatTranscriptLine = (
  event: MessageEvent,
  observedAt: Date,
): string => {
  const text = event.message.text.replace(/[\r\n]+/g, ' ');
  return `[${formatWarsawTimestamp(observedAt)}] <${event.user.login}>: ${text}\n`;
};

export class ChatTranscript {
  constructor(
    private readonly directory: string,
    private readonly now: () => number = Date.now,
    private readonly startedAt: string = runtimeConfig.logs.startedAt,
  ) {
    mkdirSync(directory, { recursive: true });
  }

  write(event: MessageEvent): void {
    const observedAt = getObservedAt(event, this.now());
    const line = formatTranscriptLine(event, observedAt);
    const directory = path.join(
      this.directory,
      getRunLogDirectoryName(observedAt, this.startedAt),
    );
    mkdirSync(directory, { recursive: true });
    appendFileSync(path.join(directory, CHAT_LOG_VALUE), line, {
      encoding: UTF8_VALUE,
      flag: A_VALUE,
    });
  }
}
