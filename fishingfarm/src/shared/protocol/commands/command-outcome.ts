import type { BotsMessageType } from '../bots-message-type.js';

export enum CommandOutcome {
  Departed = 'departed',
  AlreadyAtSea = 'already-at-sea',
  InMine = 'in-mine',
  InMeadow = 'in-meadow',
  Arrived = 'arrived',
  NotAtSea = 'not-at-sea',
  NotAtShore = 'not-at-shore',
  Caught = 'caught',
  NothingCaught = 'nothing-caught',
  PoliceCheck = 'police-check',
  Muted = 'muted',
  RodNotReady = 'rod-not-ready',
  Started = 'started',
  AlreadyBusy = 'already-busy',
  ToolNotReady = 'tool-not-ready',
  Scouted = 'scouted',
  ScoutNotReady = 'scout-not-ready',
  Relocated = 'relocated',
  NoScoutedPosition = 'no-scouted-position',
  Answered = 'answered',
  Sent = 'sent',
  Sold = 'sold',
  UnknownGoods = 'unknown-goods',
  NotOwned = 'not-owned',
  NotEnough = 'not-enough',
  Claimed = 'claimed',
  AlreadyDone = 'already-done',
  Offered = 'offered',
  Taken = 'taken',
  Cancelled = 'cancelled',
  NoActiveQuest = 'no-active-quest',
  RaidSummoned = 'raid-summoned',
  NotEnoughMembers = 'not-enough-members',
  Hit = 'hit',
  AttackNotReady = 'attack-not-ready',
  Upgraded = 'upgraded',
  LevelTooLow = 'level-too-low',
  MaxLevel = 'max-level',
  BossDefeated = 'boss-defeated',
  NoBoss = 'no-boss',
  BossActive = 'boss-active',
  Deposited = 'deposited',
  Withdrawn = 'withdrawn',
  DepositExists = 'deposit-exists',
  NoDeposit = 'no-deposit',
  BankCooldown = 'bank-cooldown',
  Collected = 'collected',
  NoExpedition = 'no-expedition',
  NotBack = 'not-back',
  ExpeditionCooldown = 'expedition-cooldown',
  UnknownExpedition = 'unknown-expedition',
  // On a mine or meadow trip; the game does not say which.
  OnTrip = 'on-trip',
  LevelledUp = 'levelled-up',
}

export type CommandReply = {
  outcome: CommandOutcome;
  ok: boolean;
};

export type CommandReplies = Partial<Record<BotsMessageType, CommandReply>>;

export const accepted = (outcome: CommandOutcome): CommandReply => ({
  outcome,
  ok: true,
});

export const refused = (outcome: CommandOutcome): CommandReply => ({
  outcome,
  ok: false,
});
