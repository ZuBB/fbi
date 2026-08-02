const MESSAGE_VALUE = 'message';
const ERROR_VALUE = 'error';

export const getSocketErrorMetadata = (
  event: Event,
): {
  type: string;
  message: string | undefined;
  errorName: string | undefined;
} => ({
  type: event.type,
  message:
    MESSAGE_VALUE in event && typeof event.message === 'string'
      ? event.message
      : undefined,
  errorName:
    ERROR_VALUE in event && event.error instanceof Error
      ? event.error.name
      : undefined,
});
