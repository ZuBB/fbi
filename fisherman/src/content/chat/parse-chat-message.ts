import type { ChatEvent } from '@/src/shared/protocol/chat';

type ParseChatMessageOptions = {
  observedAtMs: number;
};

export function parseChatMessage(
  element: Element,
  { observedAtMs }: ParseChatMessageOptions,
): ChatEvent | null {
  const nodeHTML = element.innerHTML.trim();

  if (!nodeHTML) {
    return null;
  }

  return {
    occuredAt: new Date(observedAtMs),
    nodeHTML,
  };
}
