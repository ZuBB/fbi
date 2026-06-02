import { parseChatMessage } from '@/src/content/chat/parse-chat-message';
import type { ChatEvent } from '@/src/shared/protocol/chat';

type ObserveChatOptions = {
  chatLogContainerSelector: string;
  onMessage: (event: ChatEvent) => void;
};

const MAX_RECENT_NODE_SIGNATURES = 100;

const normalizeNodeSignature = (element: Element) =>
  element.innerHTML.replace(/\s+/g, ' ').trim();

export function observeChat({
  chatLogContainerSelector,
  onMessage,
}: ObserveChatOptions) {
  const seenElements = new WeakSet<Element>();
  const recentNodeSignatures = new Set<string>();
  const recentNodeSignatureQueue: string[] = [];
  let rootObserver: MutationObserver | null = null;

  const rememberNodeSignature = (signature: string) => {
    recentNodeSignatures.add(signature);
    recentNodeSignatureQueue.push(signature);

    if (recentNodeSignatureQueue.length > MAX_RECENT_NODE_SIGNATURES) {
      const oldestSignature = recentNodeSignatureQueue.shift();

      if (oldestSignature) {
        recentNodeSignatures.delete(oldestSignature);
      }
    }
  };

  const shouldProcessElement = (
    element: Element,
    chatLogContainer: Element | null,
  ): boolean => {
    if (seenElements.has(element)) {
      return false;
    }

    if (!chatLogContainer || element === chatLogContainer) {
      return false;
    }

    if (!chatLogContainer.contains(element)) {
      return false;
    }

    if (!element.isConnected) {
      return false;
    }

    const signature = normalizeNodeSignature(element);

    if (!signature) {
      return false;
    }

    if (recentNodeSignatures.has(signature)) {
      return false;
    }

    rememberNodeSignature(signature);
    return true;
  };

  const handleElement = (element: Element, chatLogContainer: Element | null) => {
    if (!shouldProcessElement(element, chatLogContainer)) {
      return;
    }

    seenElements.add(element);

    // MutationObserver does not expose a node-created timestamp, so we stamp
    // the message at the moment this node is observed entering the chat log.
    const observedAtMs = Date.now();
    const event = parseChatMessage(element, { observedAtMs });

    if (event) {
      onMessage(event);
    }
  };

  const processMutations = (mutations: MutationRecord[]) => {
    mutations.forEach((mutation) => {
      const chatLogContainer =
        mutation.target instanceof Element
          ? mutation.target.closest(chatLogContainerSelector)
          : null;

      mutation.addedNodes.forEach((node) => {
        if (!(node instanceof Element)) {
          return;
        }

        handleElement(node, chatLogContainer);
      });
    });
  };

  const observeTarget = (target: Element) => {
    rootObserver?.disconnect();

    // Once the chat log exists, observe only that subtree for new message nodes.
    rootObserver = new MutationObserver(processMutations);
    rootObserver.observe(target, {
      childList: true,
      subtree: true,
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
    rootObserver = new MutationObserver((mutations) => {
      if (bindToChatLogContainer()) {
        return;
      }

      processMutations(mutations);
    });

    rootObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  return () => rootObserver?.disconnect();
}
