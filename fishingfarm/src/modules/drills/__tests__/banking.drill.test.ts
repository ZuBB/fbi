import { describe, expect, test } from 'bun:test';

import { BankCommands } from '../../../shared/protocol/commands/bank.js';
import { CommandOutcome } from '../../../shared/protocol/commands/command-outcome.js';
import type { Commands } from '../../../shared/protocol/commands/commands.js';
import { FishingCommands } from '../../../shared/protocol/commands/fishing.js';
import { ProfileCommands } from '../../../shared/protocol/commands/profile.js';
import {
  ResultReason,
  type CommandRequest,
  type CommandResult,
} from '../../command-slot/command-result.js';
import {
  CurrentLocation,
  DepositStatus,
  type Bank,
  type Deposit,
  type Fact,
  type PlayerWorld,
} from '../../world/world.types.js';
import {
  bankingDrill,
  depositAmount,
  type BankingMemory,
} from '../banking.drill.js';
import { DrillPhase, StepKind, type Failure, type Step } from '../drill.js';
import { at, NOW, world } from './world-fixture.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const shifted = (ms: number, from = NOW): Date => new Date(from.getTime() + ms);

const fact = <T>(value: T, observedAt = NOW, messageId = 'reply'): Fact<T> => ({
  value,
  observedAt,
  messageId,
});

const deposit = (
  status: DepositStatus,
  maturesAt: Date | null = null,
  messageId = 'reply',
): Fact<Deposit> => fact({ status, maturesAt }, NOW, messageId);

const NONE = deposit(DepositStatus.None);

// The bank is shore work, so the cycle is tested ashore.
const bankWorld = (
  bank: Partial<Bank> = {},
  location = CurrentLocation.Shore,
): PlayerWorld =>
  world({
    location: at(location),
    bank: { deposit: null, reopensAt: null, balance: null, ...bank },
  });

const claims = (
  input: { world?: PlayerWorld; memory?: BankingMemory; now?: Date } = {},
): boolean =>
  bankingDrill.claimsAvatar?.({
    world: input.world ?? bankWorld(),
    memory: input.memory ?? bankingDrill.initialMemory,
    run: { id: 'run', startedAt: NOW, phase: DrillPhase.Loop },
    now: input.now ?? NOW,
  }) ?? false;

const step = (
  input: { world?: PlayerWorld; memory?: BankingMemory; now?: Date } = {},
): Step =>
  bankingDrill.loop({
    world: input.world ?? bankWorld(),
    memory: input.memory ?? bankingDrill.initialMemory,
    run: { id: 'run', startedAt: NOW, phase: DrillPhase.Loop },
    now: input.now ?? NOW,
  });

const requestOf = (value: Step): CommandRequest | null =>
  value.kind === StepKind.Command ? value.request : null;

const waitUntil = (value: Step): Date | undefined =>
  value.kind === StepKind.Wait ? value.until : undefined;

const answered = (
  command: Commands,
  outcome: CommandOutcome,
  messageId = 'reply',
): CommandResult => ({
  ok: true,
  executionId: 'execution',
  command,
  request: { command },
  outcome,
  messageId,
  observedAt: NOW.toISOString(),
});

const timedOut = (command: Commands): CommandResult => ({
  ok: false,
  executionId: 'execution',
  command,
  request: { command },
  reason: ResultReason.Timeout,
  outcome: null,
});

describe('depositAmount', () => {
  test.each([
    [49_999, 0],
    [50_000, 50_000],
    [99_999, 50_000],
    [390_462, 350_000],
    [500_000, 500_000],
    [1_308_430, 500_000],
  ])('deposits %d as %d', (balance, amount) => {
    expect(depositAmount(balance)).toBe(amount);
  });
});

describe('bankingDrill', () => {
  test('starts by asking about the deposit', () => {
    expect(requestOf(step())).toEqual({ command: BankCommands.STATUS });
  });

  test('asks for the balance before a deposit', () => {
    expect(requestOf(step({ world: bankWorld({ deposit: NONE }) }))).toEqual({
      command: ProfileCommands.BALANCE,
    });
  });

  test('asks again for a balance older than a minute', () => {
    const balance = fact(390_462, shifted(-MINUTE_MS - 1_000));

    expect(
      requestOf(step({ world: bankWorld({ deposit: NONE, balance }) })),
    ).toEqual({ command: ProfileCommands.BALANCE });
  });

  test('deposits a fresh balance in whole 50k steps, locked', () => {
    const balance = fact(390_462, shifted(-10_000));

    expect(
      requestOf(step({ world: bankWorld({ deposit: NONE, balance }) })),
    ).toEqual({ command: BankCommands.DEPOSIT, args: ['350000', 'лок'] });
  });

  test('deposits at most 500k', () => {
    const balance = fact(1_308_430);

    expect(
      requestOf(step({ world: bankWorld({ deposit: NONE, balance }) })),
    ).toEqual({ command: BankCommands.DEPOSIT, args: ['500000', 'лок'] });
  });

  test('waits half an hour on a balance below 50k, then asks again', () => {
    const balance = fact(49_999);
    const low = bankWorld({ deposit: NONE, balance });

    expect(waitUntil(step({ world: low }))).toEqual(shifted(30 * MINUTE_MS));
    expect(
      requestOf(step({ world: low, now: shifted(30 * MINUTE_MS) })),
    ).toEqual({ command: ProfileCommands.BALANCE });
  });

  test('waits for the bank to reopen after a withdrawal', () => {
    const closed = bankWorld({
      deposit: NONE,
      reopensAt: shifted(2 * HOUR_MS),
      balance: fact(390_462),
    });
    const reopenAt = shifted(2 * HOUR_MS + MINUTE_MS);

    expect(waitUntil(step({ world: closed }))).toEqual(reopenAt);
    expect(requestOf(step({ world: closed, now: reopenAt }))).toEqual({
      command: ProfileCommands.BALANCE,
    });
  });

  test('waits for a running deposit to mature, then withdraws it', () => {
    const maturesAt = shifted(10 * HOUR_MS);
    const running = bankWorld({
      deposit: deposit(DepositStatus.Running, maturesAt),
    });
    const readyAt = shifted(MINUTE_MS, maturesAt);

    expect(waitUntil(step({ world: running }))).toEqual(readyAt);
    expect(requestOf(step({ world: running, now: readyAt }))).toEqual({
      command: BankCommands.WITHDRAW,
    });
  });

  test('withdraws a deposit the game calls ready', () => {
    expect(
      requestOf(
        step({ world: bankWorld({ deposit: deposit(DepositStatus.Ready) }) }),
      ),
    ).toEqual({ command: BankCommands.WITHDRAW });
  });

  test('asks when a deposit matures if no reply said', () => {
    expect(
      requestOf(
        step({ world: bankWorld({ deposit: deposit(DepositStatus.Running) }) }),
      ),
    ).toEqual({ command: BankCommands.STATUS });
  });

  test('waits after a miss', () => {
    const memory = { misses: 1, retryAt: shifted(MINUTE_MS).toISOString() };

    expect(waitUntil(step({ memory }))).toEqual(shifted(MINUTE_MS));
    expect(requestOf(step({ memory, now: shifted(MINUTE_MS) }))).toEqual({
      command: BankCommands.STATUS,
    });
  });
});

describe('bankingDrill results', () => {
  const resultOf = (
    result: CommandResult,
    bank: Partial<Bank>,
    memory: BankingMemory = bankingDrill.initialMemory,
  ): BankingMemory | Failure | undefined =>
    bankingDrill.onResult?.(memory, result, bankWorld(bank));

  test('doubles the wait after each unanswered ask, up to half an hour', () => {
    let memory: BankingMemory = bankingDrill.initialMemory;
    const waits: number[] = [];

    for (let index = 0; index < 7; index += 1) {
      memory = resultOf(
        timedOut(BankCommands.STATUS),
        {},
        memory,
      ) as BankingMemory;
      waits.push((Date.parse(memory.retryAt ?? '') - NOW.getTime()) / 60_000);
    }

    expect(waits).toEqual([1, 2, 4, 8, 16, 30, 30]);
  });

  test('a readable answer clears the misses', () => {
    const memory = { misses: 3, retryAt: NOW.toISOString() };

    expect(
      resultOf(
        answered(BankCommands.DEPOSIT, CommandOutcome.Deposited),
        { deposit: deposit(DepositStatus.Running, shifted(10 * HOUR_MS)) },
        memory,
      ),
    ).toEqual(bankingDrill.initialMemory);
  });

  test("a reply the world did not read as the deposit's is a miss", () => {
    expect(
      resultOf(answered(BankCommands.STATUS, CommandOutcome.Answered, 'news'), {
        deposit: deposit(DepositStatus.Running, shifted(HOUR_MS), 'older'),
      }),
    ).toMatchObject({ misses: 1 });
  });

  test('a status that does not say when the deposit matures is a miss', () => {
    expect(
      resultOf(answered(BankCommands.STATUS, CommandOutcome.Answered), {
        deposit: deposit(DepositStatus.Running),
      }),
    ).toMatchObject({ misses: 1 });
  });

  test('a deposit the game answers with its offer is a miss', () => {
    expect(
      resultOf(answered(BankCommands.DEPOSIT, CommandOutcome.Deposited), {
        deposit: NONE,
      }),
    ).toMatchObject({ misses: 1 });
  });

  test('a deposit refused while the bank is closed is an answer', () => {
    expect(
      resultOf(
        {
          ok: false,
          executionId: 'execution',
          command: BankCommands.DEPOSIT,
          request: { command: BankCommands.DEPOSIT },
          reason: ResultReason.Refused,
          outcome: CommandOutcome.BankCooldown,
          messageId: 'reply',
        },
        { deposit: NONE, reopensAt: shifted(HOUR_MS) },
      ),
    ).toEqual(bankingDrill.initialMemory);
  });

  test('a refusal the cycle cannot act on fails the run', () => {
    expect(
      resultOf(
        {
          ok: false,
          executionId: 'execution',
          command: BankCommands.WITHDRAW,
          request: { command: BankCommands.WITHDRAW },
          reason: ResultReason.Refused,
          outcome: CommandOutcome.NoDeposit,
          messageId: 'refusal',
        },
        { deposit: deposit(DepositStatus.Ready, null, 'older') },
      ),
    ).toEqual({ failed: true, reason: 'The bank refused: no-deposit' });
  });

  test('"only ashore" is a miss: the world had the place wrong', () => {
    expect(
      resultOf(
        {
          ok: false,
          executionId: 'execution',
          command: BankCommands.STATUS,
          request: { command: BankCommands.STATUS },
          reason: ResultReason.Refused,
          outcome: CommandOutcome.NotAtShore,
          messageId: 'refusal',
        },
        { deposit: NONE },
      ),
    ).toMatchObject({ misses: 1 });
  });

  test("a return ashore is not the bank's answer", () => {
    const memory = { misses: 2, retryAt: NOW.toISOString() };

    expect(
      resultOf(
        answered(FishingCommands.RETURN, CommandOutcome.Arrived),
        { deposit: NONE },
        memory,
      ),
    ).toEqual(memory);
  });

  test('a withdrawal that leaves no deposit is an answer', () => {
    expect(
      resultOf(answered(BankCommands.WITHDRAW, CommandOutcome.Withdrawn), {
        deposit: NONE,
      }),
    ).toEqual(bankingDrill.initialMemory);
  });

  test('a balance the world read is an answer', () => {
    expect(
      resultOf(answered(ProfileCommands.BALANCE, CommandOutcome.Answered), {
        balance: fact(390_462),
      }),
    ).toEqual(bankingDrill.initialMemory);
  });
});

describe('bankingDrill as shore work', () => {
  const atSea = bankWorld({}, CurrentLocation.Sea);

  test('waits for the shore at sea, without asking the balance there', () => {
    expect(step({ world: atSea })).toEqual({
      kind: StepKind.Wait,
      reason: 'Check the deposit: waiting for the shore',
      until: undefined,
    });
    expect(
      step({ world: bankWorld({ deposit: NONE }, CurrentLocation.Sea) }),
    ).toMatchObject({
      kind: StepKind.Wait,
      reason: 'Check the balance to deposit: waiting for the shore',
    });
    expect(claims({ world: atSea })).toBe(false);
  });

  test('never brings the player back for the bank', () => {
    const ready = bankWorld(
      { deposit: deposit(DepositStatus.Ready) },
      CurrentLocation.Sea,
    );

    expect(requestOf(step({ world: ready }))).toBeNull();
  });

  test('claims the player ashore while the bank has work', () => {
    expect(claims()).toBe(true);
  });

  test('lets the player go while it waits', () => {
    const running = bankWorld({
      deposit: deposit(DepositStatus.Running, shifted(HOUR_MS)),
    });
    const backingOff = {
      misses: 1,
      retryAt: shifted(MINUTE_MS).toISOString(),
    };

    expect(claims({ world: running })).toBe(false);
    expect(claims({ memory: backingOff })).toBe(false);
  });

  test('waits in the mine', () => {
    expect(
      requestOf(step({ world: bankWorld({}, CurrentLocation.Mine) })),
    ).toBeNull();
  });
});

// TEMPORARY: goes away with the switch in banking.drill.ts.
describe('bankingDrill switched off for @gazdazubb', () => {
  const gazdazubb = (bank: Partial<Bank> = {}): PlayerWorld => ({
    ...bankWorld(bank),
    player: '@gazdazubb',
  });

  test('only waits ashore, whatever the bank needs', () => {
    for (const bank of [
      {},
      { deposit: NONE, balance: fact(400_000) },
      { deposit: deposit(DepositStatus.Ready) },
    ] satisfies Partial<Bank>[]) {
      expect(step({ world: gazdazubb(bank) })).toEqual({
        kind: StepKind.Wait,
        reason: 'Banking is switched off for @gazdazubb',
        until: undefined,
      });
      expect(claims({ world: gazdazubb(bank) })).toBe(false);
    }
  });

  test('still banks for other players', () => {
    expect(requestOf(step())).toEqual({ command: BankCommands.STATUS });
    expect(claims()).toBe(true);
  });
});
