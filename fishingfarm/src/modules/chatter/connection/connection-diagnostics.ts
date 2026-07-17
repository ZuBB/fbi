export const getSocketErrorMetadata = (event: Event): {
  type: string;
  message: string | undefined;
  errorName: string | undefined;
} => ({
  type: event.type,
  message: 'message' in event && typeof event.message === 'string' ? event.message : undefined,
  errorName: 'error' in event && event.error instanceof Error ? event.error.name : undefined,
});
