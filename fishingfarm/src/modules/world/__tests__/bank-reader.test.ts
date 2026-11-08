import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { PlayersRepository } from '../../../infra/db/index.js';
import {
  closeInMemoryDatabase,
  createInMemoryDatabase,
} from '../../../infra/db/test-utils.js';
import { createNoopLogger } from '../../../shared/testing/noop-logger.js';
import { createRawMessageProcessor } from '../../processor/testing/raw-message-processor.js';
import { MessageScheduler } from '../../scheduler/index.js';
import { readPlayerWorld } from '../read-player-world.js';
import { DepositStatus, type Bank } from '../world.types.js';

const PLAYER = {
  id: '@gazdazubb',
  login: 'gazdazubb',
  twitchUserId: '1392174604',
};
const T0 = Date.parse('2026-11-08T10:00:00.000Z');
const at = (seconds: number): Date => new Date(T0 + seconds * 1_000);
const MINUTE = 60;
const HOUR = 60 * MINUTE;

// Texts are copied from recorded production chat.
const OFFER =
  '💎 @gazdazubb, депозит (макс 500,000🪶): !вклад <сума> — 3% за 10г (можна зняти) | !вклад <сума> лок — 5% за 10г (не можна зняти достроково)';
const PLACED = '💎 @gazdazubb вклав 🔒 150000💰 під 5% на 10г → 157500💰';
const RUNNING = '💎 @gazdazubb, 🔒 400000→420000💰 (5%) ⏱️3г 2хв';
const READY = '💎 @gazdazubb, депозит дозрів! 200000→210000💰 | !вклад зняти';
const WITHDRAWN =
  '💎 @gazdazubb зняв депозит: +210000💰 (з відсотками!) | Баланс: 390462💰';
const BALANCE =
  '💰 @gazdazubb: 245201 хутро (зароблено: 55285746, витрачено: 61272054)';

describe('readPlayerWorld bank', () => {
  let db: ReturnType<typeof createInMemoryDatabase>;
  let processRaw: ReturnType<typeof createRawMessageProcessor>;

  const bankAt = (seconds: number): Bank =>
    readPlayerWorld(db, PLAYER.id, at(seconds)).bank;

  beforeEach(() => {
    db = createInMemoryDatabase();
    new PlayersRepository(db).ensure(PLAYER);
    processRaw = createRawMessageProcessor({
      db,
      scheduler: new MessageScheduler(db, createNoopLogger(), () => T0),
    });
  });

  afterEach(() => closeInMemoryDatabase(db));

  test('knows nothing without bank replies', () => {
    expect(bankAt(0)).toEqual({
      deposit: null,
      reopensAt: null,
      balance: null,
    });
  });

  test('reads the offer as no deposit', async () => {
    const id = await processRaw({ text: OFFER, at: at(0) });

    expect(bankAt(1).deposit).toEqual({
      value: { status: DepositStatus.None, maturesAt: null },
      observedAt: at(0),
      messageId: id,
    });
  });

  test('a new deposit matures ten hours after it is placed', async () => {
    await processRaw({ text: PLACED, at: at(0) });

    expect(bankAt(1).deposit?.value).toEqual({
      status: DepositStatus.Running,
      maturesAt: at(10 * HOUR),
    });
  });

  test('a running deposit matures when its time left says', async () => {
    await processRaw({ text: RUNNING, at: at(0) });

    expect(bankAt(1).deposit?.value).toEqual({
      status: DepositStatus.Running,
      maturesAt: at(3 * HOUR + 2 * MINUTE),
    });
  });

  test('reads a matured deposit as ready', async () => {
    await processRaw({ text: PLACED, at: at(0) });
    await processRaw({ text: READY, at: at(10 * HOUR) });

    expect(bankAt(10 * HOUR + 1).deposit?.value).toEqual({
      status: DepositStatus.Ready,
      maturesAt: null,
    });
  });

  test('a withdrawal closes the bank for two hours and tells the balance', async () => {
    await processRaw({ text: READY, at: at(0) });
    const id = await processRaw({ text: WITHDRAWN, at: at(10) });

    expect(bankAt(11)).toEqual({
      deposit: {
        value: { status: DepositStatus.None, maturesAt: null },
        observedAt: at(10),
        messageId: id,
      },
      reopensAt: at(10 + 2 * HOUR),
      balance: { value: 390_462, observedAt: at(10), messageId: id },
    });
  });

  test('an early withdrawal reads the same way', async () => {
    await processRaw({
      text: '💎 @gazdazubb зняв достроково: +400000💰 | Втрачено відсотків: 20000💰 | Баланс: 533488💰',
      at: at(0),
    });

    expect(bankAt(1)).toMatchObject({
      deposit: { value: { status: DepositStatus.None } },
      reopensAt: at(2 * HOUR),
      balance: { value: 533_488 },
    });
  });

  test('takes the reopening time from a refused deposit', async () => {
    await processRaw({
      text: '@gazdazubb, зачекайте 1г 59хв після зняття вкладу!',
      at: at(0),
    });

    expect(bankAt(1)).toMatchObject({
      deposit: { value: { status: DepositStatus.None } },
      reopensAt: at(HOUR + 59 * MINUTE),
    });
  });

  test('a deposit the game says exists runs until a status tells when', async () => {
    await processRaw({ text: '@gazdazubb, у вас вже є депозит!', at: at(0) });

    expect(bankAt(1).deposit?.value).toEqual({
      status: DepositStatus.Running,
      maturesAt: null,
    });
  });

  test('reads no deposit from a refused withdrawal', async () => {
    await processRaw({ text: PLACED, at: at(0) });
    await processRaw({ text: '@gazdazubb, у вас немає депозиту!', at: at(10) });

    expect(bankAt(11).deposit?.value.status).toBe(DepositStatus.None);
  });

  test("skips other '💎' news", async () => {
    await processRaw({ text: PLACED, at: at(0) });
    await processRaw({
      text: '💎 @gazdazubb стояв на березі і помітив щось блискуче в піску... Скарб! +199💰! ✨',
      at: at(10),
    });

    expect(bankAt(11).deposit?.observedAt).toEqual(at(0));
  });

  test('takes the newer of the asked balance and a withdrawal', async () => {
    await processRaw({ text: WITHDRAWN, at: at(0) });
    await processRaw({ text: BALANCE, at: at(10) });

    expect(bankAt(11).balance?.value).toBe(245_201);

    await processRaw({ text: WITHDRAWN, at: at(20) });

    expect(bankAt(21).balance?.value).toBe(390_462);
  });

  test("ignores other players' bank replies", async () => {
    await processRaw({
      text: '💎 @ortusss, депозит дозрів! 500000→525000💰 | !вклад зняти',
      at: at(0),
    });

    expect(bankAt(1).deposit).toBeNull();
  });
});
