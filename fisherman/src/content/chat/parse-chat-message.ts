import { chatConfig } from '@/src/shared/config/chat.config';
import type { MessageDetails } from '@/src/shared/protocol/chat';

const readText = (element: Element, selector: string) =>
  element.querySelector<HTMLElement>(selector)?.innerText.trim() ?? '';
const readNodeText = (element: Element | null | undefined) =>
  element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

export function parseChatMessage(messageElement: Element): MessageDetails | null {
  const { messageRootContainer } = chatConfig.selectors;
  const { textBlockContainer } = messageRootContainer;
  const messageRoot =
    messageElement.closest(messageRootContainer.self) ?? messageElement;
  const textBlock =
    (messageElement.matches(textBlockContainer.self)
      ? messageElement
      : messageRoot.querySelector(textBlockContainer.self)) ?? messageElement;
  const author = readText(messageRoot, messageRootContainer.author);
  const addressee = readText(textBlock, textBlockContainer.addressee) || null;
  const messageTextNodes = Array.from(
    textBlock.querySelectorAll<HTMLElement>(':scope > [data-a-target="chat-message-text"]'),
  );
  const messageType =
    messageTextNodes.length > 1 ? readNodeText(messageTextNodes[0]) || null : null;
  const message =
    readNodeText(messageTextNodes.at(-1)) ||
    readText(textBlock, textBlockContainer.messageText) ||
    textBlock.textContent?.replace(/\s+/g, ' ').trim() ||
    '';

  if (!author || !message) {
    return null;
  }

  return {
    author,
    messageType,
    addressee,
    message,
    nodeHTML: messageRoot instanceof HTMLElement ? messageRoot.outerHTML : '',
  };
}
