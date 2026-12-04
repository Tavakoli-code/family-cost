import { Logger } from '@nestjs/common';
import { CategoryType, RecordStatus, TransactionType } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import type { CreateTransactionDto } from './dto/create-transaction.dto';
import { TransactionsService } from './transactions.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const OTHER_FAMILY = '00000000-0000-4000-8000-0000000000f2';
const W1 = '00000000-0000-4000-8000-0000000000a1';
const W2 = '00000000-0000-4000-8000-0000000000a2';
const W_OLD = '00000000-0000-4000-8000-0000000000a3'; // archived
const W_FOREIGN = '00000000-0000-4000-8000-0000000000b1'; // another family
const W_UNKNOWN = '00000000-0000-4000-8000-0000000000ee';
const C_EXP = '00000000-0000-4000-8000-0000000000c1';
const C_INC = '00000000-0000-4000-8000-0000000000c2';
const C_OLD = '00000000-0000-4000-8000-0000000000c3'; // archived
const C_FOREIGN = '00000000-0000-4000-8000-0000000000d1'; // another family
const USER = 'user-member';

const { INCOME, EXPENSE, TRANSFER } = TransactionType;

const walletRows = [
  { id: W1, familyId: FAMILY, status: RecordStatus.ACTIVE },
  { id: W2, familyId: FAMILY, status: RecordStatus.ACTIVE },
  { id: W_OLD, familyId: FAMILY, status: RecordStatus.INACTIVE },
  { id: W_FOREIGN, familyId: OTHER_FAMILY, status: RecordStatus.ACTIVE },
];
const categoryRows = [
  {
    id: C_EXP,
    familyId: FAMILY,
    type: CategoryType.EXPENSE,
    status: RecordStatus.ACTIVE,
  },
  {
    id: C_INC,
    familyId: FAMILY,
    type: CategoryType.INCOME,
    status: RecordStatus.ACTIVE,
  },
  {
    id: C_OLD,
    familyId: FAMILY,
    type: CategoryType.EXPENSE,
    status: RecordStatus.INACTIVE,
  },
  {
    id: C_FOREIGN,
    familyId: OTHER_FAMILY,
    type: CategoryType.EXPENSE,
    status: RecordStatus.ACTIVE,
  },
];

const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();
const HOUR = 3_600_000;

const body = (
  over: Partial<CreateTransactionDto> = {},
): CreateTransactionDto => ({
  type: EXPENSE,
  walletId: W1,
  categoryId: C_EXP,
  amountMinor: 45_000,
  occurredAt: iso(-HOUR),
  ...over,
});

function setup() {
  // A tiny database: the lookups answer from these rows and honour the family filter.
  const tx = {
    $queryRaw: jest.fn(
      async (_strings: TemplateStringsArray, id: string, familyId: string) =>
        walletRows
          .filter((w) => w.id === id && w.familyId === familyId)
          .map((w) => ({ id: w.id, status: w.status })),
    ),
    category: {
      findFirst: jest.fn(
        async ({ where }: { where: { id: string; familyId: string } }) => {
          const c = categoryRows.find(
            (r) => r.id === where.id && r.familyId === where.familyId,
          );
          return c ? { id: c.id, type: c.type, status: c.status } : null;
        },
      ),
    },
    transaction: {
      create: jest.fn(async ({ data }: { data: Record<string, any> }) => ({
        id: 'tx-1',
        type: data.type,
        amountMinor: data.amountMinor,
        note: data.note,
        occurredAt: data.occurredAt,
        version: 1,
        createdAt: new Date('2026-12-04T09:31:12Z'),
        updatedAt: new Date('2026-12-04T09:31:12Z'),
        wallet: { id: data.walletId, name: 'Home cash' },
        toWallet: data.toWalletId
          ? { id: data.toWalletId, name: 'Bank' }
          : null,
        category: data.categoryId
          ? {
              id: data.categoryId,
              name: null,
              nameKey: 'category.expense.food',
              icon: 'restaurant',
            }
          : null,
        creator: { id: data.createdBy, fullName: 'Ali Ahmadi' },
      })),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  return { tx, prisma, service: new TransactionsService(prisma as never) };
}

async function failure(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected a rejection');
}

/** [field, rule] pairs of a VALIDATION_FAILED response. */
const rules = (error: AppException) =>
  (error.details as { field: string; issues: { rule: string }[] }[]).flatMap(
    (d) => d.issues.map((i) => [d.field, i.rule]),
  );

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('creating transactions', () => {
  it('records an expense with the creator, the date and no target wallet', async () => {
    const { tx, service } = setup();
    const dto = body({ note: 'Vegetables and bread' });

    await service.create(FAMILY, USER, dto);

    expect(tx.transaction.create).toHaveBeenCalledTimes(1);
    expect(tx.transaction.create.mock.calls[0][0].data).toEqual({
      familyId: FAMILY,
      type: EXPENSE,
      walletId: W1,
      toWalletId: null,
      categoryId: C_EXP,
      amountMinor: 45_000,
      note: 'Vegetables and bread',
      occurredAt: new Date(dto.occurredAt),
      createdBy: USER,
    });
  });

  it('stores no note as null', async () => {
    const { tx, service } = setup();
    await service.create(FAMILY, USER, body());
    expect(tx.transaction.create.mock.calls[0][0].data.note).toBeNull();
  });

  it('records an income with an income category', async () => {
    const { tx, service } = setup();
    await service.create(
      FAMILY,
      USER,
      body({ type: INCOME, categoryId: C_INC }),
    );
    expect(tx.transaction.create.mock.calls[0][0].data).toMatchObject({
      type: INCOME,
      categoryId: C_INC,
      toWalletId: null,
    });
  });

  it('records a transfer with a target wallet and no category', async () => {
    const { tx, service } = setup();
    await service.create(
      FAMILY,
      USER,
      body({
        type: TRANSFER,
        categoryId: undefined,
        toWalletId: W2,
        amountMinor: 5_000,
      }),
    );
    expect(tx.transaction.create.mock.calls[0][0].data).toMatchObject({
      type: TRANSFER,
      walletId: W1,
      toWalletId: W2,
      categoryId: null,
      amountMinor: 5_000,
    });
  });

  it('converts a date with an offset to the right instant', async () => {
    const { tx, service } = setup();
    const local = new Date(Date.now() - 2 * HOUR);
    const offset = '+04:30';
    // The same instant, written as local time at +04:30.
    const shifted = new Date(local.getTime() + (4 * 60 + 30) * 60_000)
      .toISOString()
      .replace('Z', offset);

    await service.create(FAMILY, USER, body({ occurredAt: shifted }));

    expect(
      tx.transaction.create.mock.calls[0][0].data.occurredAt.getTime(),
    ).toBe(local.getTime());
  });

  it('returns the transaction with wallet, category and creator names but no email', async () => {
    const { tx, service } = setup();

    const result = await service.create(FAMILY, USER, body());

    expect(result).toEqual({
      id: 'tx-1',
      type: EXPENSE,
      amountMinor: 45_000,
      note: null,
      occurredAt: expect.any(Date),
      wallet: { id: W1, name: 'Home cash' },
      toWallet: null,
      category: {
        id: C_EXP,
        name: null,
        nameKey: 'category.expense.food',
        icon: 'restaurant',
      },
      createdBy: { id: USER, fullName: 'Ali Ahmadi' },
      version: 1,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
    });
    expect(
      JSON.stringify(tx.transaction.create.mock.calls[0][0].select),
    ).not.toMatch(/email|passwordHash/);
  });
});

describe('rules between fields (no database access)', () => {
  const cases: [string, Partial<CreateTransactionDto>, string[][]][] = [
    [
      'an expense without a category',
      { categoryId: undefined },
      [['categoryId', 'required']],
    ],
    [
      'an income without a category',
      { type: INCOME, categoryId: undefined },
      [['categoryId', 'required']],
    ],
    [
      'an expense with a target wallet',
      { toWalletId: W2 },
      [['toWalletId', 'notAllowed']],
    ],
    [
      'a transfer without a target wallet',
      { type: TRANSFER, categoryId: undefined },
      [['toWalletId', 'required']],
    ],
    [
      'a transfer to the same wallet',
      { type: TRANSFER, categoryId: undefined, toWalletId: W1 },
      [['toWalletId', 'differentWallet']],
    ],
    [
      'a transfer with a category',
      { type: TRANSFER, toWalletId: W2 },
      [['categoryId', 'notAllowed']],
    ],
    [
      'a date too far ahead',
      { occurredAt: iso(25 * HOUR) },
      [['occurredAt', 'dateRange']],
    ],
    [
      'a date before 2000',
      { occurredAt: '1999-12-31T23:59:59Z' },
      [['occurredAt', 'dateRange']],
    ],
  ];

  it.each(cases)(
    'rejects %s with 400 VALIDATION_FAILED',
    async (_label, over, expected) => {
      const { prisma, service } = setup();

      const error = await failure(service.create(FAMILY, USER, body(over)));

      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.getStatus()).toBe(400);
      expect(rules(error)).toEqual(expected);
      expect(prisma.$transaction).not.toHaveBeenCalled(); // nothing read, nothing locked
    },
  );

  it('accepts a date up to 24 hours ahead (time zones)', async () => {
    const { service } = setup();
    await expect(
      service.create(FAMILY, USER, body({ occurredAt: iso(23 * HOUR) })),
    ).resolves.toBeDefined();
  });

  it('reports every broken rule at once, including the date', async () => {
    const { service } = setup();
    const error = await failure(
      service.create(
        FAMILY,
        USER,
        body({
          type: TRANSFER,
          toWalletId: W1,
          categoryId: C_EXP,
          occurredAt: iso(48 * HOUR),
        }),
      ),
    );
    expect(rules(error)).toEqual([
      ['toWalletId', 'differentWallet'],
      ['categoryId', 'notAllowed'],
      ['occurredAt', 'dateRange'],
    ]);
  });
});

describe('wallets and categories of the family', () => {
  const cases: [string, Partial<CreateTransactionDto>, string[][]][] = [
    ['an unknown wallet', { walletId: W_UNKNOWN }, [['walletId', 'notFound']]],
    [
      'a wallet of another family',
      { walletId: W_FOREIGN },
      [['walletId', 'notFound']],
    ],
    ['an archived wallet', { walletId: W_OLD }, [['walletId', 'archived']]],
    [
      'an unknown target wallet',
      { type: TRANSFER, categoryId: undefined, toWalletId: W_UNKNOWN },
      [['toWalletId', 'notFound']],
    ],
    [
      'a target wallet of another family',
      { type: TRANSFER, categoryId: undefined, toWalletId: W_FOREIGN },
      [['toWalletId', 'notFound']],
    ],
    [
      'an archived target wallet',
      { type: TRANSFER, categoryId: undefined, toWalletId: W_OLD },
      [['toWalletId', 'archived']],
    ],
    [
      'an unknown category',
      { categoryId: '00000000-0000-4000-8000-0000000000ff' },
      [['categoryId', 'notFound']],
    ],
    [
      'a category of another family',
      { categoryId: C_FOREIGN },
      [['categoryId', 'notFound']],
    ],
    [
      'an archived category',
      { categoryId: C_OLD },
      [['categoryId', 'archived']],
    ],
    [
      'an expense with an income category',
      { categoryId: C_INC },
      [['categoryId', 'typeMismatch']],
    ],
    [
      'an income with an expense category',
      { type: INCOME, categoryId: C_EXP },
      [['categoryId', 'typeMismatch']],
    ],
  ];

  it.each(cases)(
    'rejects %s with 400 VALIDATION_FAILED and writes nothing',
    async (_label, over, expected) => {
      const { tx, service } = setup();

      const error = await failure(service.create(FAMILY, USER, body(over)));

      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.getStatus()).toBe(400);
      expect(rules(error)).toEqual(expected);
      expect(tx.transaction.create).not.toHaveBeenCalled();
    },
  );

  it('reports wallet and category problems together', async () => {
    const { service } = setup();
    const error = await failure(
      service.create(
        FAMILY,
        USER,
        body({ walletId: W_OLD, categoryId: C_INC }),
      ),
    );
    expect(rules(error)).toEqual([
      ['walletId', 'archived'],
      ['categoryId', 'typeMismatch'],
    ]);
  });

  it('answers a wallet or category of another family exactly like an unknown id', async () => {
    const { service } = setup();
    const unknownWallet = await failure(
      service.create(FAMILY, USER, body({ walletId: W_UNKNOWN })),
    );
    const foreignWallet = await failure(
      service.create(FAMILY, USER, body({ walletId: W_FOREIGN })),
    );
    expect(foreignWallet.details).toEqual(unknownWallet.details);

    const unknownCategory = await failure(
      service.create(
        FAMILY,
        USER,
        body({ categoryId: '00000000-0000-4000-8000-0000000000ff' }),
      ),
    );
    const foreignCategory = await failure(
      service.create(FAMILY, USER, body({ categoryId: C_FOREIGN })),
    );
    expect(foreignCategory.details).toEqual(unknownCategory.details);
  });

  it('looks the category up inside the family', async () => {
    const { tx, service } = setup();
    await service.create(FAMILY, USER, body());
    expect(tx.category.findFirst).toHaveBeenCalledWith({
      where: { id: C_EXP, familyId: FAMILY },
      select: { id: true, type: true, status: true },
    });
  });

  it('does not look up a category for a transfer', async () => {
    const { tx, service } = setup();
    await service.create(
      FAMILY,
      USER,
      body({ type: TRANSFER, categoryId: undefined, toWalletId: W2 }),
    );
    expect(tx.category.findFirst).not.toHaveBeenCalled();
  });
});

describe('locking the wallets', () => {
  it('reads the wallet FOR SHARE, scoped to the family and not deleted', async () => {
    const { tx, service } = setup();

    await service.create(FAMILY, USER, body());

    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');
    expect(sql).toContain('FROM wallets');
    expect(sql).toContain('family_id');
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain('FOR SHARE');
    expect(values).toEqual([W1, FAMILY]);
  });

  it('locks both wallets of a transfer, always in the same order', async () => {
    const { tx, service } = setup();

    await service.create(
      FAMILY,
      USER,
      body({
        type: TRANSFER,
        categoryId: undefined,
        walletId: W2,
        toWalletId: W1,
      }),
    );

    const lockedIds = tx.$queryRaw.mock.calls.map(
      (call) => (call as unknown[])[1],
    );
    expect(lockedIds).toEqual([W1, W2]); // sorted, whichever is the source
  });

  it('runs the reads, the checks and the insert in one database transaction', async () => {
    const { prisma, service } = setup();
    await service.create(FAMILY, USER, body());
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});

describe('other behaviour', () => {
  it('logs ids and the type only: no amount, no note', async () => {
    const { service } = setup();

    await service.create(
      FAMILY,
      USER,
      body({ amountMinor: 123_456, note: 'Secret note' }),
    );

    expect(log).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0][0] as string;
    expect(line).toContain('tx-1');
    expect(line).toContain('EXPENSE');
    expect(line).not.toContain('123456');
    expect(line).not.toContain('Secret note');
  });

  it('does not log a refused transaction', async () => {
    const { service } = setup();
    await failure(
      service.create(FAMILY, USER, body({ categoryId: undefined })),
    );
    await failure(service.create(FAMILY, USER, body({ walletId: W_UNKNOWN })));
    expect(log).not.toHaveBeenCalled();
  });

  it('rethrows unexpected database errors', async () => {
    const { tx, service } = setup();
    tx.transaction.create.mockRejectedValue(new Error('connection lost'));
    await expect(service.create(FAMILY, USER, body())).rejects.toThrow(
      'connection lost',
    );
  });

  it('lets a wallet go below zero: there is no overdraft rule', async () => {
    const { service } = setup();
    await expect(
      service.create(FAMILY, USER, body({ amountMinor: 2_000_000_000 })),
    ).resolves.toBeDefined();
  });
});
