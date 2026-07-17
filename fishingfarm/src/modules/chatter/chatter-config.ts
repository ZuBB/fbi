import { runtimeConfig } from '../../shared/index.js';

export const chatterConfig = {
  senderUsername: runtimeConfig.chatter.senderUsername,
  channels: [runtimeConfig.chatter.channelUsername],
  expectedChannelLogin: runtimeConfig.chatter.channelUsername.toLowerCase(),
  incomingMessageDedupeLimit: 2000,
  reconnectWatchdogMs: 60_000,
  restartDelayMs: 1_000,
  driftIntervalMs: 15_000,
  driftWarningMs: 5_000,
} as const;
