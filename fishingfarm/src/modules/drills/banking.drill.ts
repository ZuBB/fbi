import { MILLISECONDS_PER_MINUTE } from '../../shared/constants/time.js';
import {
  BankCommands,
  LOCKED_DEPOSIT,
} from '../../shared/protocol/commands/bank.js';
import { CommandOutcome } from '../../shared/protocol/commands/command-outcome.js';
import { FishingCommands } from '../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../shared/protocol/commands/profile.js';
import {
  ResultReason,
  type CommandResult,
} from '../command-slot/command-result.js';
import {
  DepositStatus,
  type Fact,
  type PlayerWorld,
} from '../world/world.types.js';
import {
  command,
  DrillKind,
  failure,
  wait,
  type Drill,
  type DrillContext,
  type Step,
} from './drill.js';
import { shoreErrand, type ShoreErrand } from './shore-errand.js';

export type BankingMemory = {
  // Bank asks in a row that brought no reply, or one the world could not read.
  misses: number;
  // After a miss, the bank is not asked again before this time.
  retryAt: string | null;
};

// Deposits go in whole steps; less than one step on hand is not deposited.
const DEPOSIT_STEP = 50_000;
// The most the game takes in one deposit.
const DEPOSIT_MAX = 500_000;
// The game shows time left in whole minutes, so a deposit can mature, and the
// bank reopen, up to a minute after the time read from it.
const MARGIN_MS = MILLISECONDS_PER_MINUTE;
// A balance older than this is asked again before it is deposited.
const BALANCE_FRESH_MS = MILLISECONDS_PER_MINUTE;
// Half an hour: how long a balance below one step waits before it is asked
// again, and the longest wait after misses.
const RECHECK_MS = 1_800_000;
// Each further miss doubles the wait, up to RECHECK_MS.
const RETRY_BASE_MS = MILLISECONDS_PER_MINUTE;
const RETRY_FACTOR = 2;

const INITIAL_MEMORY: BankingMemory = { misses: 0, retryAt: null };
// TEMPORARY: banking is switched off for this player. Its run stays active but
// only waits: it sends nothing and never claims the avatar. Delete this and
// bankingOff to bring it back.
const BANKING_OFF_PLAYER = '@gazdazubb';
const BANKING_OFF_REASON = `Banking is switched off for ${BANKING_OFF_PLAYER}`;

const bankingOff = (world: PlayerWorld): boolean =>
  world.player === BANKING_OFF_PLAYER;

const later = (time: Date, ms: number): Date => new Date(time.getTime() + ms);

// Whole steps of the balance, at most the game's cap.
export const depositAmount = (balance: number): number =>
  Math.min(Math.floor(balance / DEPOSIT_STEP) * DEPOSIT_STEP, DEPOSIT_MAX);

const depositStep = (world: PlayerWorld, now: Date): Step => {
  const { reopensAt, balance } = world.bank;

  if (reopensAt && later(reopensAt, MARGIN_MS) > now) {
    return wait(
      'Bank reopens after the withdrawal',
      later(reopensAt, MARGIN_MS),
    );
  }

  const amount = balance ? depositAmount(balance.value) : 0;
  const recheckAt = balance ? later(balance.observedAt, RECHECK_MS) : null;

  if (amount < DEPOSIT_STEP && recheckAt && recheckAt > now) {
    return wait(`Balance below ${DEPOSIT_STEP}💰`, recheckAt);
  }

  if (!balance || later(balance.observedAt, BALANCE_FRESH_MS) < now) {
    return command(ProfileCommands.BALANCE, 'Check the balance to deposit');
  }

  return command(
    {
      command: BankCommands.DEPOSIT,
      args: [String(amount), LOCKED_DEPOSIT],
    },
    `Deposit ${amount}💰`,
  );
};

// Whether the world read the command's reply as this fact.
const readAs = (result: CommandResult, fact: Fact<unknown> | null): boolean =>
  result.outcome !== null &&
  result.messageId !== undefined &&
  fact?.messageId === result.messageId;

// An answer the world can read moves the cycle on; anything else would only
// be asked again at once. Other '💎' news is not read as the deposit's.
const progressed = (result: CommandResult, world: PlayerWorld): boolean => {
  const { deposit, reopensAt, balance } = world.bank;

  if (result.command === ProfileCommands.BALANCE) {
    return readAs(result, balance);
  }

  if (!deposit || !readAs(result, deposit)) {
    return false;
  }

  const { status, maturesAt } = deposit.value;

  switch (result.command) {
    case BankCommands.STATUS:
      return status !== DepositStatus.Running || maturesAt !== null;
    case BankCommands.DEPOSIT:
      return (
        status !== DepositStatus.None ||
        (reopensAt !== null && reopensAt > world.now)
      );
    default:
      return status === DepositStatus.None;
  }
};

const missed = (memory: BankingMemory, now: Date): BankingMemory => {
  const misses = memory.misses + 1;
  const delayMs = Math.min(
    RETRY_BASE_MS * RETRY_FACTOR ** (misses - 1),
    RECHECK_MS,
  );

  return { misses, retryAt: later(now, delayMs).toISOString() };
};

// What the cycle would do next if the bank were at hand.
const cycleStep = (context: DrillContext<BankingMemory>): Step => {
  const { world, memory, now } = context;
  const retryAt = memory.retryAt ? new Date(memory.retryAt) : null;
  const deposit = world.bank.deposit?.value;

  if (retryAt && retryAt > now) {
    return wait('The bank did not answer', retryAt);
  }

  if (!deposit) {
    return command(BankCommands.STATUS, 'Check the deposit');
  }

  if (deposit.status === DepositStatus.None) {
    return depositStep(world, now);
  }

  if (deposit.status === DepositStatus.Ready) {
    return command(BankCommands.WITHDRAW, 'Withdraw the matured deposit');
  }

  if (!deposit.maturesAt) {
    return command(BankCommands.STATUS, 'Ask when the deposit matures');
  }

  const readyAt = later(deposit.maturesAt, MARGIN_MS);

  return readyAt <= now
    ? command(BankCommands.WITHDRAW, 'Withdraw the matured deposit')
    : wait('Deposit matures', readyAt);
};

// The bank works only ashore and can wait for the next landing, so the cycle
// never brings the player back. The balance is asked ashore too: one asked at
// sea would be stale by the landing.
const errand = (context: DrillContext<BankingMemory>): ShoreErrand =>
  shoreErrand(context.world, cycleStep(context), { now: context.now });

// Keeps a locked deposit working: deposits the balance in whole 50k steps,
// at most 500k, withdraws it once it matures ten hours later, and deposits
// again when the bank reopens two hours after that. Deposits and withdrawals
// typed by hand are read the same way.
//
// All of it is shore work: at sea the drill waits for a landing, and ashore it
// keeps the blocking drill waiting until the bank is done. A refusal the cycle
// cannot act on fails the run; "only ashore" is not one, since it only means
// the world had the place wrong.
export const bankingDrill: Drill<BankingMemory> = {
  id: 'banking',
  name: 'Banking',
  kind: DrillKind.Nonblocking,
  implemented: true,
  initialMemory: INITIAL_MEMORY,

  claimsAvatar: (context: DrillContext<BankingMemory>) =>
    !bankingOff(context.world) && errand(context).claims,

  loop: (context: DrillContext<BankingMemory>) =>
    bankingOff(context.world) ? wait(BANKING_OFF_REASON) : errand(context).step,

  onResult: (memory, result, world) => {
    // A return ashore is not the bank's answer.
    if (result.command === FishingCommands.RETURN) {
      return memory;
    }

    if (progressed(result, world)) {
      return INITIAL_MEMORY;
    }

    if (
      !result.ok &&
      result.reason === ResultReason.Refused &&
      result.outcome !== CommandOutcome.NotAtShore
    ) {
      return failure(`The bank refused: ${result.outcome}`);
    }

    return missed(memory, world.now);
  },
};
