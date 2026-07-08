import { type MessageDetails, MessageTypeReason } from '@/src/shared/protocol/chat';
import { FISHING_BOT_DISPLAY_NAME } from '@/src/shared/constants/chat';
import { messageRootContainerSelector } from './selectors.const';

type MessageType = {
  dedicated: string | null;
  fallback: string | null;
  reason: MessageTypeReason | null;
};

type MessageTypeResult = {
  messageType: string | null;
  reason: MessageTypeReason | null;
};

const authorSelector = '.chat-author__display-name';
const addresseeSelector = '.mention-fragment';
const messageTypeRegex =
  /^\p{Extended_Pictographic}(?:\uFE0F)?(?: ?\p{Extended_Pictographic}(?:\uFE0F)?)*$/u;

const readNodeText = (element: Element | null| undefined): string | null => {
  return element?.textContent?.replace(/\s+/g, ' ').trim() || null;
}

const getAuthor = (messageRoot: Element): string | null => {
  const authorContainer = messageRoot.querySelector(authorSelector);

  if (!authorContainer) {
    console.error('Author container not found');
    return null;
  }

  return readNodeText(authorContainer);
};

const getAddressee = (
  messageElement: Element,
  messageTypeReason: MessageTypeReason | null,
): string | null => {
  const addresseeContainer = messageElement.querySelector(addresseeSelector);

  if (!addresseeContainer) {
    return null;
  }

  const addresseeText = readNodeText(addresseeContainer);

  if (!addresseeText) {
    return null;
  }

  const check0 = messageTypeReason !== MessageTypeReason.TOO_LONG;
  // starts with @
  const check1 = check0 && addresseeText.charAt(0) === '@';
  // longer than 1 character
  const check2 = check1 && addresseeText.length >= 2;
  // no spaces
  const check3 = check2 && !addresseeText.includes(' ');
  // only letters, numbers and underscores
  const check4 = check3 && /[A-Za-z0-9_]/.test(addresseeText);

  return check4 ? addresseeText : null;
};

const getMessageTypeV1 = (messageElement: Element): MessageTypeResult => {
  const directChildren = Array.from(messageElement.children);

  if (directChildren.length <= 1) {
    return { messageType: null, reason: MessageTypeReason.MISSING_HOST };
  }

  const contentText = readNodeText(directChildren.at(0));

  if (contentText === null) {
    return { messageType: null, reason: MessageTypeReason.MISSING_CONTENT_TEXT };
  }

  if (contentText.includes('@')) {
    return { messageType: null, reason: MessageTypeReason.CONTAINS_AT_SIGN };
  }

  if (contentText.length > 10) {
    return { messageType: null, reason: MessageTypeReason.TOO_LONG };
  }

  if (!messageTypeRegex.test(contentText!)) {
    return { messageType: null, reason: MessageTypeReason.INVALID_CHARS };
  }

  return { messageType: contentText, reason: null };
};

const getMessageTypeV2 = (messageBodyText: string | null): string | null => {
  if (messageBodyText === null) {
    return null;
  }

  return messageBodyText.slice(0, 10).match(messageTypeRegex)?.[0] || null;
};

const getMessageType = (messageElement: Element): MessageType => {
  const { messageType, reason } = getMessageTypeV1(messageElement);
  let messageType2: string | null = null;

  if (messageType === null) {
    messageType2 = getMessageTypeV2(readNodeText(messageElement));
  }

  return {
    dedicated: messageType,
    reason,
    fallback: messageType2,
  };
};

const getMessage = (
  messageElement: Element,
  hasMessageType: boolean,
  hasAddressee: boolean,
): string | null => {
  const children = Array.from(messageElement.children);
  const bothMetaFieldsPresent = hasMessageType && hasAddressee;
  const onlyOneMetaFieldPresent = !!(Number(hasMessageType) ^ Number(hasAddressee));

  if (bothMetaFieldsPresent) {
    return readNodeText(children.at(2)) || null;
  }

  if (onlyOneMetaFieldPresent) {
    return children.slice(1).map(readNodeText).filter(Boolean).join(' ') || null;
  }

  return children.map(readNodeText).filter(Boolean).join(' ') || null;
};

export function parseChatMessage(messageElement: Element): MessageDetails | null {
  const messageRoot = messageElement.closest(messageRootContainerSelector);
  let fullMessage: string | null = null;
  let author: string | null = null;

  if (messageRoot === null) {
    console.error('Message root not found');
  } else {
    fullMessage = readNodeText(messageRoot);
    author = getAuthor(messageRoot);
  }

  const messageTypes = getMessageType(messageElement);
  const { dedicated, fallback, reason } = messageTypes;
  const addressee = getAddressee(messageElement, reason);
  const message = getMessage(messageElement, !!dedicated, !!addressee);

  if (!author || !message) {
    return null;
  }

  return {
    author,
    messageType: dedicated,
    messageTypeFallback: fallback,
    messageTypeReason: author === FISHING_BOT_DISPLAY_NAME ? null : reason,
    addressee,
    message,
    fullMessage,
    nodeHTML: messageRoot instanceof HTMLElement ? messageRoot.outerHTML : '',
  };
}
