import { Prisma } from '@prisma/client';
import { balanceOf } from './wallet-balance';
import { WalletBalancesService } from './wallet-balances.service';

const F = '00000000-0000-4000-8000-0000000000f1';
const OTHER_FAMILY = '00000000-0000-4000-8000-0000000000f2';
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const C = '00000000-0000-4000-8000-0000000000c3';
const D = '00000000-0000-4000-8000-0000000000d4';

type TxType = 'INCOME' | 'EXPENSE' | 'TRANSFER';

interface LedgerRow {
  familyId: string;
  type: TxType;
  walletId: string;
  toWalletId: string | null;
  amountMinor: number;
  deletedAt: Date | null;
}

const base = { familyId: F, toWalletId: null, deletedAt: null };
const income = (
  walletId: string,
  amountMinor: number,
  over: Partial<LedgerRow> = {},
): LedgerRow => ({
  ...base,
  type: 'INCOME',
  walletId,
  amountMinor,
  ...over,
});
const expense = (
  walletId: string,
  amountMinor: number,
  over: Partial<LedgerRow> = {},
): LedgerRow => ({
  ...base,
  type: 'EXPENSE',
  walletId,
  amountMinor,
  ...over,
});
const transfer = (
  from: string,
  to: string,
  amountMinor: number,
  over: Partial<LedgerRow> = {},
): LedgerRow => ({
  ...base,
  type: 'TRANSFER',
  walletId: from,
  toWalletId: to,
  amountMinor,
  ...over,
});
const DELETED = { deletedAt: new Date('2026-12-01T00:00:00Z') };

// ---------- a tiny in-memory stand-in for transaction.groupBy ----------

const SUPPORTED_FILTERS = new Set([
  'familyId',
  'deletedAt',
  'walletId',
  'type',
  'toWalletId',
]);

function matches(row: LedgerRow, where: Record<string, unknown>): boolean {
  for (const key of Object.keys(where)) {
    if (!SUPPORTED_FILTERS.has(key))
      throw new Error(`fake ledger: unsupported filter "${key}"`);
  }
  if (where.familyId !== undefined && row.familyId !== where.familyId)
    return false;
  if (where.deletedAt !== undefined) {
    if (where.deletedAt !== null)
      throw new Error('fake ledger: unsupported deletedAt filter');
    if (row.deletedAt !== null) return false;
  }
  if (where.walletId !== undefined && row.walletId !== where.walletId)
    return false;
  if (where.type !== undefined && row.type !== where.type) return false;
  if (where.toWalletId !== undefined) {
    const filter = where.toWalletId;
    if (typeof filter === 'string') {
      if (row.toWalletId !== filter) return false;
    } else if (
      typeof filter === 'object' &&
      filter !== null &&
      (filter as { not?: unknown }).not === null
    ) {
      if (row.toWalletId === null) return false;
    } else {
      throw new Error('fake ledger: unsupported toWalletId filter');
    }
  }
  return true;
}

interface GroupByArgs {
  by: string[];
  where: Record<string, unknown>;
}

function fakeDb(ledger: LedgerRow[]) {
  const groupBy = jest.fn(async ({ by, where }: GroupByArgs) => {
    const groups = new Map<
      string,
      { keys: Record<string, unknown>; sum: number }
    >();
    for (const row of ledger.filter((r) => matches(r, where))) {
      const record = row as unknown as Record<string, unknown>;
      const keys = Object.fromEntries(
        by.map((field) => [field, record[field]]),
      );
      const id = by.map((field) => String(record[field])).join('|');
      const group = groups.get(id) ?? { keys, sum: 0 };
      group.sum += row.amountMinor;
      groups.set(id, group);
    }
    return [...groups.values()].map((g) => ({
      ...g.keys,
      _sum: { amountMinor: g.sum },
    }));
  });
  const $transaction = jest.fn(
    (operations: Promise<unknown>[], _options?: unknown) =>
      Promise.all(operations),
  );
  return {
    db: { transaction: { groupBy }, $transaction },
    groupBy,
    $transaction,
  };
}

function setup(ledger: LedgerRow[]) {
  const fake = fakeDb(ledger);
  return { ...fake, service: new WalletBalancesService(fake.db as never) };
}

const plain = (totals: Map<string, unknown>) => Object.fromEntries(totals);

// ---------- tests ----------

describe('WalletBalancesService.getTotals', () => {
  // A: income 500, expense 200, transfer out 300 (to B)
  // B: transfer in 300, transfer out 50 (to C), expense 25
  // C: transfer in 50
  // Ignored: deleted rows, rows of another family
  const ledger = [
    income(A, 500),
    expense(A, 200),
    transfer(A, B, 300),
    transfer(B, C, 50),
    expense(B, 25),
    income(A, 9999, DELETED),
    transfer(A, B, 7777, DELETED),
    income(A, 111, { familyId: OTHER_FAMILY }),
  ];

  it('sums each wallet by kind, counting a transfer on both of its wallets', async () => {
    const { service } = setup(ledger);

    expect(plain(await service.getTotals(F))).toEqual({
      [A]: {
        incomeMinor: 500,
        expenseMinor: 200,
        transfersInMinor: 0,
        transfersOutMinor: 300,
      },
      [B]: {
        incomeMinor: 0,
        expenseMinor: 25,
        transfersInMinor: 300,
        transfersOutMinor: 50,
      },
      [C]: {
        incomeMinor: 0,
        expenseMinor: 0,
        transfersInMinor: 50,
        transfersOutMinor: 0,
      },
    });
  });

  it('leaves out wallets with no transactions', async () => {
    const totals = await setup(ledger).service.getTotals(F);
    expect(totals.has(D)).toBe(false);
  });

  it('gives the balances worked out by hand', async () => {
    const totals = await setup(ledger).service.getTotals(F);
    const openings = [
      { id: A, openingBalanceMinor: 1000 },
      { id: B, openingBalanceMinor: 200 },
      { id: C, openingBalanceMinor: 0 },
      { id: D, openingBalanceMinor: 700 },
    ];

    expect(openings.map((w) => balanceOf(w, totals))).toEqual([
      1000, // 1000 + 500 - 200 - 300
      425, //  200 + 300 - 50 - 25
      50, //     0 + 50
      700, //  no transactions
    ]);
  });

  it('keeps the family total equal to openings + income - expenses (transfers net to zero)', async () => {
    const totals = await setup(ledger).service.getTotals(F);
    const wallets = [
      { id: A, openingBalanceMinor: 1000 },
      { id: B, openingBalanceMinor: 200 },
      { id: C, openingBalanceMinor: 0 },
      { id: D, openingBalanceMinor: 700 },
    ];

    const sumOfBalances = wallets.reduce(
      (sum, w) => sum + balanceOf(w, totals),
      0,
    );

    expect(sumOfBalances).toBe(1900 + 500 - (200 + 25));
  });

  it('ignores deleted transactions, and takes them back into account if they are not deleted', async () => {
    const rows = [income(A, 100), expense(A, 30)];
    const { service } = setup(rows);
    expect((await service.getTotals(F)).get(A)?.expenseMinor).toBe(30);

    rows[1].deletedAt = new Date();
    expect((await service.getTotals(F)).get(A)?.expenseMinor ?? 0).toBe(0);

    rows[1].deletedAt = null;
    expect((await service.getTotals(F)).get(A)?.expenseMinor).toBe(30);
  });

  it('ignores a deleted transfer on both of its wallets', async () => {
    const { service } = setup([transfer(A, B, 300, DELETED)]);
    expect((await service.getTotals(F)).size).toBe(0);
  });

  it('counts one transfer once on each side', async () => {
    const totals = await setup([transfer(A, B, 300)]).service.getTotals(F);
    expect(totals.get(A)).toEqual({
      incomeMinor: 0,
      expenseMinor: 0,
      transfersInMinor: 0,
      transfersOutMinor: 300,
    });
    expect(totals.get(B)).toEqual({
      incomeMinor: 0,
      expenseMinor: 0,
      transfersInMinor: 300,
      transfersOutMinor: 0,
    });
  });

  it('adds several transactions of the same kind', async () => {
    const totals = await setup([
      income(A, 100),
      income(A, 250),
      income(A, 5),
    ]).service.getTotals(F);
    expect(totals.get(A)?.incomeMinor).toBe(355);
  });

  it('does not overflow 32 bits when many large amounts add up', async () => {
    const totals = await setup([
      income(A, 2_000_000_000),
      income(A, 2_000_000_000),
    ]).service.getTotals(F);
    expect(totals.get(A)?.incomeMinor).toBe(4_000_000_000);
  });

  it('returns an empty map for an empty ledger', async () => {
    expect((await setup([]).service.getTotals(F)).size).toBe(0);
  });

  it('only reads the family it was asked about', async () => {
    const { service } = setup(ledger);
    expect((await service.getTotals(OTHER_FAMILY)).get(A)?.incomeMinor).toBe(
      111,
    );
    expect((await service.getTotals(OTHER_FAMILY)).size).toBe(1);
  });
});

describe('WalletBalancesService.getTotals for one wallet', () => {
  const ledger = [
    income(A, 500),
    transfer(A, B, 300),
    transfer(B, C, 50),
    expense(B, 25),
    income(C, 7),
  ];

  it('returns only that wallet, with the same numbers as the family-wide query', async () => {
    const { service } = setup(ledger);

    const one = await service.getTotals(F, B);
    const all = await service.getTotals(F);

    expect([...one.keys()]).toEqual([B]);
    expect(one.get(B)).toEqual(all.get(B));
    expect(one.get(B)).toEqual({
      incomeMinor: 0,
      expenseMinor: 25,
      transfersInMinor: 300,
      transfersOutMinor: 50,
    });
  });

  it('returns an empty map for a wallet with no transactions', async () => {
    expect((await setup(ledger).service.getTotals(F, D)).size).toBe(0);
  });

  it('filters both queries by that wallet (as source, and as transfer target)', async () => {
    const { service, groupBy } = setup(ledger);
    await service.getTotals(F, B);

    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['walletId', 'type'],
        where: { familyId: F, deletedAt: null, walletId: B },
      }),
    );
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['toWalletId'],
        where: {
          familyId: F,
          deletedAt: null,
          type: 'TRANSFER',
          toWalletId: B,
        },
      }),
    );
  });
});

describe('WalletBalancesService queries', () => {
  it('scopes the family-wide queries to the family and to live transactions', async () => {
    const { service, groupBy } = setup([]);
    await service.getTotals(F);

    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['walletId', 'type'],
        where: { familyId: F, deletedAt: null },
      }),
    );
    expect(groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        by: ['toWalletId'],
        where: {
          familyId: F,
          deletedAt: null,
          type: 'TRANSFER',
          toWalletId: { not: null },
        },
      }),
    );
  });

  it('runs both queries in one repeatable-read transaction', async () => {
    const { service, $transaction } = setup([income(A, 1)]);
    await service.getTotals(F);

    expect($transaction).toHaveBeenCalledTimes(1);
    expect($transaction).toHaveBeenCalledWith(expect.any(Array), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect($transaction.mock.calls[0][0]).toHaveLength(2);
  });
});
