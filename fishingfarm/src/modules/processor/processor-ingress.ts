import type { MessageEventEnvelope } from '../../shared/protocol/chat.js';
import type { IncomingIrcMessageJobData } from '../../shared/protocol/chatter.js';

const getRawTagString = (
  tags: Record<string, unknown>,
  key: string,
): string | null => {
  const value = tags[key];

  return typeof value === 'string' && value.trim() ? value : null;
};

const getSentAt = (tags: Record<string, unknown>): string => {
  // Jobs queued before the mapper kept a numeric send time only hold `tmiSentTs`.
  const raw = tags['tmi-sent-ts'] ?? tags.tmiSentTs;
  const timestamp =
    typeof raw === 'string' || typeof raw === 'number' ? Number(raw) : NaN;

  return Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString()
    : new Date().toISOString();
};

const getAuthor = (tags: Record<string, unknown>): string => {
  const displayName = getRawTagString(tags, 'display-name');
  const username = getRawTagString(tags, 'username');
  return displayName ?? username ?? '';
};

export const toMessageJobData = (
  data: IncomingIrcMessageJobData,
): MessageEventEnvelope => {
  const { tags } = data;
  const occuredAt = getSentAt(tags);
  const author = getAuthor(tags);
  const messageId = getRawTagString(tags, 'id') ?? `irc:${occuredAt}!${author}`;

  const event: MessageEventEnvelope = {
    messageId,
    occuredAt,
    originalEvent: data,
    transformedEvent: {
      author,
      addressee: null,
      messageTypeString: null,
      messageType: null,
      message: data.message,
      meaning: null,
    },
  };

  return event;
};

// After a long downtime the queue holds days of chat. What it says about the
// game is no longer true, and processing it would only confuse the world state.
export const MAX_MESSAGE_AGE_MS = 2 * 24 * 60 * 60 * 1000;

export const isStaleMessage = (
  event: MessageEventEnvelope,
  nowMs: number = Date.now(),
): boolean => nowMs - Date.parse(event.occuredAt) > MAX_MESSAGE_AGE_MS;
