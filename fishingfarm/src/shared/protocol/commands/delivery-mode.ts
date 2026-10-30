// What happens when Twitch never confirms that a command reached the chat.
export enum DeliveryMode {
  // The transport holds the player's queue and resends the same text.
  Ensure = 'ensure',
  // One attempt; a lost command is not reported to the drill.
  BestEffort = 'best-effort',
  // One attempt; the drill decides what to do about a lost command.
  Report = 'report',
}
