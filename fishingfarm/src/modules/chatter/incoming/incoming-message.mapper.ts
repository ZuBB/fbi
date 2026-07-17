import type { IncomingIrcMessageJobData } from '../../../shared/protocol/chatter.js';
import type { MessageEvent } from '../chatter-types.js';

export const toIncomingIrcMessage = (
  event: MessageEvent,
  senderUsername: string,
): IncomingIrcMessageJobData => {
  const sentAt = event.tags.tmiSentTs;
  return {
    channel: event.channel.toString(),
    tags: {
      ...event.tags,
      id: event.message.id,
      'display-name': event.user.display,
      ...(typeof sentAt === 'string' ? { 'tmi-sent-ts': sentAt } : {}),
    },
    message: event.message.text,
    self: event.user.login.toLowerCase() === senderUsername.toLowerCase(),
  };
};
