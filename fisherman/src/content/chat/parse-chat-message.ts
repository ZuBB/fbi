import type { ChatEvent } from '@/src/shared/protocol/chat';

type ParseChatMessageOptions = {
  observedAtMs: number;
};

const CHAT_MESSAGE_ROOT_SELECTOR = '[data-a-target="chat-line-message"]';

const readText = (element: Element, selector: string) =>
  element.querySelector<HTMLElement>(selector)?.innerText.trim() ?? '';

export function parseChatMessage(
  messageElement: Element,
  { observedAtMs }: ParseChatMessageOptions,
): ChatEvent | null {
  const messageRoot =
    messageElement.closest(CHAT_MESSAGE_ROOT_SELECTOR) ?? messageElement;
  const author = readText(messageRoot, '.chat-author__display-name');
  const addressee = readText(messageRoot, '.mention-fragment') || undefined;
  const message =
    readText(messageRoot, '[data-a-target="chat-message-text"]') ||
    readText(messageElement, '[data-a-target="chat-message-text"]') ||
    messageElement.textContent?.replace(/\s+/g, ' ').trim() ||
    '';

  if (!author || !message) {
    return null;
  }

  return {
    occuredAt: new Date(observedAtMs),
    author,
    addressee,
    message,
  };
}
