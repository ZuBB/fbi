type DroppedCause = { reason?: unknown };

const DUPLICATE_REASON = 'msg_duplicate';

// tmi rejects say() with the dropped-message event as the error's cause.
export const isDuplicateDrop = (error: unknown): boolean =>
  error instanceof Error &&
  (error.cause as DroppedCause | null | undefined)?.reason === DUPLICATE_REASON;
