import type { ObservationsRepository } from '../../infra/db/index.js';
import type { ObservationRow } from '../../infra/db/schema.js';
import {
  MILLISECONDS_PER_MINUTE,
  MINUTES_PER_HOUR,
} from '../../shared/constants/time.js';
import { BotsMessageType } from '../../shared/protocol/bots-message-type.js';
import { toFact } from './observed-fact.js';
import {
  DepositStatus,
  type Bank,
  type Deposit,
  type Fact,
} from './world.types.js';

type Report = {
  row: ObservationRow;
  deposit: Deposit;
  // Set by a withdrawal or the game refusing a deposit after one.
  reopensAt: Date | null;
  // What a withdrawal says is left on hand.
  balance: number | null;
};

const BANK_TYPES = [
  BotsMessageType.BANK_DEPOSIT,
  BotsMessageType.BANK_DEPOSIT_EXISTS,
  BotsMessageType.BANK_NO_DEPOSIT,
  BotsMessageType.BANK_WITHDRAWAL_COOLDOWN,
];
// '💎' also opens other news, such as treasure found ashore. Those are skipped,
// so a few more reports than one are read.
const REPORTS_READ = 20;
const MILLISECONDS_PER_HOUR = MINUTES_PER_HOUR * MILLISECONDS_PER_MINUTE;
// The game refuses a new deposit for two hours after a withdrawal.
const REOPEN_AFTER_WITHDRAWAL_HOURS = 2;
const REOPEN_AFTER_WITHDRAWAL_MS =
  REOPEN_AFTER_WITHDRAWAL_HOURS * MILLISECONDS_PER_HOUR;
// 'депозит (макс 500,000🪶): !вклад <сума> — 3% за 10г (можна зняти) | …'
const OFFER_PREFIX = 'депозит (макс';
// 'вклав 🔒 150000💰 під 5% на 10г → 157500💰'
const PLACED_PATTERN = /^вклав .* на (\d+)г →/u;
// '🔒 400000→420000💰 (5%) ⏱️3г 2хв'
const RUNNING_PATTERN = /\d+→\d+💰.*⏱️?\s*(?:(\d+)г)?\s*(?:(\d+)хв)?/u;
// 'депозит дозрів! 200000→210000💰 | !вклад зняти'
const READY_PREFIX = 'депозит дозрів!';
// 'зняв депозит: +210000💰 (з відсотками!) | Баланс: 390462💰', or
// 'зняв достроково: +400000💰 | Втрачено відсотків: 20000💰 | Баланс: 533488💰'
const WITHDRAWN_PREFIX = 'зняв ';
const WITHDRAWN_BALANCE_PATTERN = /Баланс: (\d+)💰/u;
// 'зачекайте 1г 59хв після зняття вкладу!'
const COOLDOWN_PATTERN = /^зачекайте (?:(\d+)г )?(\d+)хв/u;
// '245201 хутро (зароблено: 55285746, витрачено: 61272054)'
const FUR_BALANCE_PATTERN = /^(\d+) хутро/u;
const NO_DEPOSIT: Deposit = { status: DepositStatus.None, maturesAt: null };

const timeOf = (row: ObservationRow): Date => new Date(row.occurred_at);

const after = (row: ObservationRow, ms: number): Date =>
  new Date(timeOf(row).getTime() + ms);

const durationMs = (
  hours: string | undefined,
  minutes: string | undefined,
): number | null =>
  hours === undefined && minutes === undefined
    ? null
    : Number(hours ?? 0) * MILLISECONDS_PER_HOUR +
      Number(minutes ?? 0) * MILLISECONDS_PER_MINUTE;

const running = (maturesAt: Date | null): Deposit => ({
  status: DepositStatus.Running,
  maturesAt,
});

const report = (
  row: ObservationRow,
  deposit: Deposit,
  extra: Partial<Pick<Report, 'reopensAt' | 'balance'>> = {},
): Report => ({ row, deposit, reopensAt: null, balance: null, ...extra });

const withdrawalOf = (row: ObservationRow): Report => {
  const balance = row.text.match(WITHDRAWN_BALANCE_PATTERN)?.[1];

  return report(row, NO_DEPOSIT, {
    reopensAt: after(row, REOPEN_AFTER_WITHDRAWAL_MS),
    balance: balance === undefined ? null : Number(balance),
  });
};

// What a '💎' reply says about the deposit; null for other '💎' news.
const depositReportOf = (row: ObservationRow): Report | null => {
  const text = row.text;
  const placed = text.match(PLACED_PATTERN);
  const shown = text.match(RUNNING_PATTERN);

  if (text.startsWith(OFFER_PREFIX)) {
    return report(row, NO_DEPOSIT);
  }

  if (placed) {
    return report(
      row,
      running(after(row, Number(placed[1]) * MILLISECONDS_PER_HOUR)),
    );
  }

  if (text.startsWith(READY_PREFIX)) {
    return report(row, { status: DepositStatus.Ready, maturesAt: null });
  }

  if (text.startsWith(WITHDRAWN_PREFIX)) {
    return withdrawalOf(row);
  }

  if (shown) {
    const leftMs = durationMs(shown[1], shown[2]);

    return report(row, running(leftMs === null ? null : after(row, leftMs)));
  }

  return null;
};

const reportOf = (row: ObservationRow): Report | null => {
  switch (row.type) {
    case BotsMessageType.BANK_DEPOSIT_EXISTS:
      return report(row, running(null));
    case BotsMessageType.BANK_NO_DEPOSIT:
      return report(row, NO_DEPOSIT);
    case BotsMessageType.BANK_WITHDRAWAL_COOLDOWN: {
      const left = row.text.match(COOLDOWN_PATTERN);
      const leftMs = left ? durationMs(left[1], left[2]) : null;

      return report(row, NO_DEPOSIT, {
        reopensAt: leftMs === null ? null : after(row, leftMs),
      });
    }
    default:
      return depositReportOf(row);
  }
};

// `баланс` and a withdrawal both tell the fur on hand; the newer one counts.
const balanceOf = (
  observations: ObservationsRepository,
  playerId: string,
  reports: Report[],
): Fact<number> | null => {
  const asked = observations.latest(playerId, [BotsMessageType.FUR_BALANCE]);
  const askedBalance = asked?.text.match(FUR_BALANCE_PATTERN)?.[1];
  const withdrawal = reports.find((item): boolean => item.balance !== null);
  const facts = [
    asked && askedBalance !== undefined
      ? toFact(asked, Number(askedBalance))
      : null,
    withdrawal ? toFact(withdrawal.row, withdrawal.balance ?? 0) : null,
  ].filter((fact): fact is Fact<number> => fact !== null);

  return (
    facts.toSorted(
      (left, right): number =>
        right.observedAt.getTime() - left.observedAt.getTime(),
    )[0] ?? null
  );
};

// The player's own bank replies, whoever typed the command that caused them.
export const readBank = (
  observations: ObservationsRepository,
  playerId: string,
): Bank => {
  const reports = observations
    .recent(playerId, BANK_TYPES, REPORTS_READ)
    .flatMap((row): Report[] => {
      const parsed = reportOf(row);

      return parsed ? [parsed] : [];
    });
  const latest = reports[0];

  return Object.freeze({
    deposit: latest ? toFact(latest.row, latest.deposit) : null,
    reopensAt:
      reports.find((item): boolean => item.reopensAt !== null)?.reopensAt ??
      null,
    balance: balanceOf(observations, playerId, reports),
  });
};
