import { runtimeConfig } from '../../shared/index.js';

const INCOMING_MESSAGE_DEDUPE_LIMIT = 2_000;
const RECONNECT_WATCHDOG_MS = 60_000;
const RESTART_DELAY_MS = 1_000;
// Consecutive failed starts double the restart delay up to this cap.
const RESTART_MAX_DELAY_MS = 30_000;
const DRIFT_INTERVAL_MS = 15_000;
const DRIFT_WARNING_MS = 5_000;
const CREDENTIAL_RETRY_MS = 60_000;
// The shortest wait for Twitch to confirm a sent message (USERSTATE).
const CONFIRMATION_TIMEOUT_MS = 5_000;

export const chatterConfig = {
  channels: [runtimeConfig.chatter.channelUsername],
  expectedChannelLogin: runtimeConfig.chatter.channelUsername.toLowerCase(),
  incomingMessageDedupeLimit: INCOMING_MESSAGE_DEDUPE_LIMIT,
  reconnectWatchdogMs: RECONNECT_WATCHDOG_MS,
  restartDelayMs: RESTART_DELAY_MS,
  restartMaxDelayMs: RESTART_MAX_DELAY_MS,
  driftIntervalMs: DRIFT_INTERVAL_MS,
  driftWarningMs: DRIFT_WARNING_MS,
  credentialRetryMs: CREDENTIAL_RETRY_MS,
  confirmationTimeoutMs: CONFIRMATION_TIMEOUT_MS,
} as const;
