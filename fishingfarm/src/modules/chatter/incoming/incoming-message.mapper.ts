import type { IncomingIrcMessageJobData } from '../../../shared/protocol/chatter.js';
import type { MessageEvent } from '../chatter-types.js';

export const toIncomingIrcMessage = (
  event: MessageEvent,
  senderUsername: string,
): IncomingIrcMessageJobData => {
  // The library parses the send time into a number; only a string was kept,
  // so the processor stamped every message with the moment it handled it.
  const sentAt = event.tags.tmiSentTs;
  const hasSentAt =
    typeof sentAt === 'string' ||
    (typeof sentAt === 'number' && Number.isFinite(sentAt));
  return {
    channel: event.channel.toString(),
    tags: {
      ...event.tags,
      id: event.message.id,
      'display-name': event.user.display,
      ...(hasSentAt ? { 'tmi-sent-ts': String(sentAt) } : {}),
    },
    message: event.message.text,
    self: event.user.login.toLowerCase() === senderUsername.toLowerCase(),
  };
};
