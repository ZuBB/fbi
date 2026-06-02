import type { ChatSelectors } from '@/src/shared/config/chat.config';
import type { ChatEvent } from '@/src/shared/protocol/chat';

type ParseChatMessageOptions = {
  observedAtMs: number;
  selectors: ChatSelectors;
};

const readText = (element: Element, selector: string) =>
  element.querySelector<HTMLElement>(selector)?.innerText.trim() ?? '';

export function parseChatMessage(
  messageElement: Element,
  { observedAtMs, selectors }: ParseChatMessageOptions,
): ChatEvent | null {
  const { messageRootContainer } = selectors;
  const { textBlockContainer } = messageRootContainer;
  const messageRoot =
    messageElement.closest(messageRootContainer.self) ?? messageElement;
  const textBlock =
    (messageElement.matches(textBlockContainer.self)
      ? messageElement
      : messageRoot.querySelector(textBlockContainer.self)) ?? messageElement;
  const author = readText(messageRoot, messageRootContainer.author);
  const messageType = readText(textBlock, textBlockContainer.messageType) || undefined;
  const addressee = readText(textBlock, textBlockContainer.addressee) || undefined;
  const message =
    readText(textBlock, textBlockContainer.messageText) ||
    textBlock.textContent?.replace(/\s+/g, ' ').trim() ||
    '';

  if (!author || !message) {
    return null;
  }

  return {
    occuredAt: new Date(observedAtMs),
    author,
    messageType,
    addressee,
    message,
  };
}
