export type IncomingIrcMessageJobData = {
  channel: string;
  tags: Record<string, unknown>;
  message: string;
  self: boolean;
};

export type OutgoingMessageJobData = {
  outgoingMessageId: number;
};
