import type { ChatSelectors } from '@/src/shared/config/chat.config';
import { parseChatMessage } from '@/src/content/chat/parse-chat-message';
import type { ChatEvent } from '@/src/shared/protocol/chat';

type ObserveChatOptions = {
  chatLogContainerSelector: string;
  chatMessageSelector: string;
  chatMessageRootSelector: string;
  chatSelectors: ChatSelectors;
  onMessage: (event: ChatEvent) => void;
};

const DUPLICATE_SUPPRESSION_MS = 5000;

const getChatMessageElement = (
  element: Element,
  chatMessageSelector: string,
): Element | null => {
  if (element.matches(chatMessageSelector)) {
    return element;
  }

  return element.querySelector(chatMessageSelector);
};

const getMessageSignature = (messageElement: Element) =>
  (chatMessageRootSelector: string) => {
    const messageRoot =
      messageElement.closest(chatMessageRootSelector) ?? messageElement;

    return [
      messageRoot.getAttribute('data-a-user') ?? '',
      messageRoot.getAttribute('aria-label') ?? '',
      messageRoot.innerHTML.replace(/\s+/g, ' ').trim(),
    ].join('|');
  };

export function observeChat({
  chatLogContainerSelector,
  chatMessageSelector,
  chatMessageRootSelector,
  chatSelectors,
  onMessage,
}: ObserveChatOptions) {
  const seenElements = new WeakSet<Element>();
  const recentSignatures = new Map<string, number>();
  let rootObserver: MutationObserver | null = null;

  const isDuplicateMessage = (messageElement: Element, observedAtMs: number) => {
    const signature = getMessageSignature(messageElement)(chatMessageRootSelector);

    if (!signature) {
      return true;
    }

    for (const [knownSignature, seenAt] of recentSignatures) {
      if (observedAtMs - seenAt > DUPLICATE_SUPPRESSION_MS) {
        recentSignatures.delete(knownSignature);
      }
    }

    const previousSeenAt = recentSignatures.get(signature);

    if (
      previousSeenAt &&
      observedAtMs - previousSeenAt <= DUPLICATE_SUPPRESSION_MS
    ) {
      return true;
    }

    recentSignatures.set(signature, observedAtMs);
    return false;
  };

  const handleAddedElement = (element: Element) => {
    const messageElement = getChatMessageElement(element, chatMessageSelector);

    if (!messageElement || seenElements.has(messageElement)) {
      return;
    }

    if (!messageElement.isConnected) {
      return;
    }

    // MutationObserver does not expose a node-created timestamp, so we stamp
    // the message at the moment this node is observed entering the chat log.
    const observedAtMs = Date.now();

    if (isDuplicateMessage(messageElement, observedAtMs)) {
      return;
    }

    seenElements.add(messageElement);

    const event = parseChatMessage(messageElement, {
      observedAtMs,
      selectors: chatSelectors,
    });

    if (event) {
      onMessage(event);
    }
  };

  const processChatLogMutations = (mutations: MutationRecord[]) => {
    mutations.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }

        handleAddedElement(node);
      });
    });
  };

  const markExistingMessagesAsSeen = (chatLogContainer: Element) => {
    const observedAtMs = Date.now();

    chatLogContainer.querySelectorAll(chatMessageSelector).forEach((messageNode) => {
      seenElements.add(messageNode);
      isDuplicateMessage(messageNode, observedAtMs);
    });
  };

  const observeTarget = (target: Element) => {
    rootObserver?.disconnect();

    // Treat the current chat log snapshot as backlog so only later additions
    // are forwarded to the backend.
    markExistingMessagesAsSeen(target);

    // Once the chat log exists, observe only that subtree for new message nodes.
    rootObserver = new MutationObserver(processChatLogMutations);
    rootObserver.observe(target, {
      childList: true,
      subtree: false,
    });
  };

  const bindToChatLogContainer = () => {
    const chatLogContainer = document.querySelector(chatLogContainerSelector);

    if (!chatLogContainer) {
      return false;
    }

    observeTarget(chatLogContainer);
    return true;
  };

  if (!bindToChatLogContainer() && document.body) {
    // Bootstrap on the full page until Twitch mounts the chat log container.
    rootObserver = new MutationObserver(() => {
      if (bindToChatLogContainer()) {
        return;
      }
    });

    rootObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  return () => rootObserver?.disconnect();
}
