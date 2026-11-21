import type {
  ControlCommand,
  ControlEvent,
} from '../../shared/protocol/control.js';

export type ScreenshotResult = Extract<
  ControlCommand,
  { type: 'screenshot.result' }
>;

// Sends an event to every connected overlay and says how many got it.
export type OverlaySender = (event: ControlEvent) => number;

// Lets bot services talk to the overlays without owning the control socket.
export type OverlayLink = {
  // How many overlays got the event; 0 while the control socket is down.
  send(event: ControlEvent): number;
  // Called by the control service; returns the detach function.
  attach(sender: OverlaySender): () => void;
  receiveScreenshot(result: ScreenshotResult): void;
  // Returns the unsubscribe function.
  onScreenshot(listener: (result: ScreenshotResult) => void): () => void;
};

export const createOverlayLink = (): OverlayLink => {
  let sender: OverlaySender | null = null;
  const listeners = new Set<(result: ScreenshotResult) => void>();

  return {
    send: (event: ControlEvent): number => sender?.(event) ?? 0,
    attach(next: OverlaySender): () => void {
      sender = next;
      return (): void => {
        if (sender === next) sender = null;
      };
    },
    receiveScreenshot(result: ScreenshotResult): void {
      for (const listener of listeners) listener(result);
    },
    onScreenshot(listener: (result: ScreenshotResult) => void): () => void {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
  };
};
