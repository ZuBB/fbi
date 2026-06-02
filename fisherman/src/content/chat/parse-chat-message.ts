import type { ChatEvent } from '@/src/shared/protocol/chat';

type ParseChatMessageOptions = {
  observedAtMs: number;
};

export function parseChatMessage(
  messageElement: Element,
  { observedAtMs }: ParseChatMessageOptions,
): ChatEvent | null {
  const nodeHTML = messageElement.innerHTML.trim();

  if (!nodeHTML) {
    return null;
  }

  return {
    occuredAt: new Date(observedAtMs),
    nodeHTML,
  };
}
