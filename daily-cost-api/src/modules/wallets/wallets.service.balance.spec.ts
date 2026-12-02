import { Logger } from '@nestjs/common';
import { RecordStatus, WalletType } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { emptyTotals, type LedgerTotals } from './wallet-balance';
import { WalletsService } from './wallets.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const W1 = '00000000-0000-4000-8000-0000000000a1';
const W2 = '00000000-0000-4000-8000-0000000000a2';
const USER = 'user-admin';

const wallet = (
  id: string,
  openingBalanceMinor: number,
  over: Record<string, unknown> = {},
) => ({
  id,
  name: `Wallet ${id.slice(-2)}`,
  type: WalletType.CASH,
  openingBalanceMinor,
  status: RecordStatus.ACTIVE,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
  creator: { id: 'user-owner', fullName: 'Ali Ahmadi' },
  ...over,
});

const totals = (over: Partial<LedgerTotals>): LedgerTotals => ({
  ...emptyTotals(),
  ...over,
});

function setup() {
  const prisma = {
    wallet: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const balances = { getTotals: jest.fn() };
  return {
    prisma,
    balances,
    service: new WalletsService(prisma as never, balances as never),
  };
}

async function failure(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected a rejection');
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('balances in GET /wallets', () => {
  it('adds the calculated balance to every wallet, from one query for the whole family', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([
      wallet(W1, 1000),
      wallet(W2, 200),
    ]);
    balances.getTotals.mockResolvedValue(
      new Map([
        [
          W1,
          totals({
            incomeMinor: 500,
            expenseMinor: 100,
            transfersOutMinor: 300,
          }),
        ],
      ]),
    );

    const result = await service.list(FAMILY);

    expect(
      result.map((w) => [w.id, w.openingBalanceMinor, w.balanceMinor]),
    ).toEqual([
      [W1, 1000, 1100], // 1000 + 500 - 100 - 300
      [W2, 200, 200], //   no transactions: the opening balance
    ]);
    expect(balances.getTotals).toHaveBeenCalledTimes(1);
    expect(balances.getTotals).toHaveBeenCalledWith(FAMILY);
  });

  it('shows the balance of archived wallets too', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([
      wallet(W1, 100, { status: RecordStatus.INACTIVE }),
    ]);
    balances.getTotals.mockResolvedValue(
      new Map([[W1, totals({ incomeMinor: 50 })]]),
    );

    const [archived] = await service.list(FAMILY, true);

    expect(archived.status).toBe(RecordStatus.INACTIVE);
    expect(archived.balanceMinor).toBe(150);
  });

  it('can show a negative balance and one beyond 32 bits', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([
      wallet(W1, 100),
      wallet(W2, 2_000_000_000),
    ]);
    balances.getTotals.mockResolvedValue(
      new Map([
        [W1, totals({ expenseMinor: 500 })],
        [W2, totals({ incomeMinor: 4_000_000_000 })],
      ]),
    );

    expect((await service.list(FAMILY)).map((w) => w.balanceMinor)).toEqual([
      -400, 6_000_000_000,
    ]);
  });

  it('returns an empty list without failing', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([]);
    balances.getTotals.mockResolvedValue(new Map());
    expect(await service.list(FAMILY)).toEqual([]);
  });
});

describe('balance of a single wallet', () => {
  it('get: asks for the totals of that wallet only', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(wallet(W1, 1000));
    balances.getTotals.mockResolvedValue(
      new Map([[W1, totals({ transfersInMinor: 250 })]]),
    );

    const result = await service.get(FAMILY, W1);

    expect(result.balanceMinor).toBe(1250);
    expect(balances.getTotals).toHaveBeenCalledWith(FAMILY, W1);
  });

  it('get: does not calculate anything for a wallet that does not exist', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);

    expect((await failure(service.get(FAMILY, W1))).code).toBe(
      'WALLET_NOT_FOUND',
    );
    expect(balances.getTotals).not.toHaveBeenCalled();
  });

  it('create: the balance is the opening balance and nothing is aggregated', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null); // name is free
    prisma.wallet.create.mockResolvedValue(wallet(W1, 250_000));

    const result = await service.create(FAMILY, USER, {
      name: 'New',
      openingBalanceMinor: 250_000,
    });

    expect(result.balanceMinor).toBe(250_000);
    expect(balances.getTotals).not.toHaveBeenCalled();
  });

  it('create: a wallet without an opening balance starts at zero', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    prisma.wallet.create.mockResolvedValue(wallet(W1, 0));
    expect(
      (await service.create(FAMILY, USER, { name: 'New' })).balanceMinor,
    ).toBe(0);
  });

  it('update: the response has the balance after the change, from the ledger', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(wallet(W1, 1000));
    prisma.wallet.update.mockResolvedValue(wallet(W1, 2000)); // opening balance corrected
    balances.getTotals.mockResolvedValue(
      new Map([[W1, totals({ incomeMinor: 500 })]]),
    );

    const result = await service.update(FAMILY, W1, USER, {
      openingBalanceMinor: 2000,
    });

    expect(result.openingBalanceMinor).toBe(2000);
    expect(result.balanceMinor).toBe(2500);
    expect(balances.getTotals).toHaveBeenCalledWith(FAMILY, W1);
  });

  it('update: an empty body still returns the current balance', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(wallet(W1, 1000));
    balances.getTotals.mockResolvedValue(
      new Map([[W1, totals({ expenseMinor: 300 })]]),
    );

    const result = await service.update(FAMILY, W1, USER, {});

    expect(result.balanceMinor).toBe(700);
    expect(prisma.wallet.update).not.toHaveBeenCalled();
  });

  it('update: archiving does not change the balance', async () => {
    const { prisma, balances, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(wallet(W1, 1000));
    prisma.wallet.update.mockResolvedValue(
      wallet(W1, 1000, { status: RecordStatus.INACTIVE }),
    );
    balances.getTotals.mockResolvedValue(
      new Map([[W1, totals({ incomeMinor: 500 })]]),
    );

    const result = await service.update(FAMILY, W1, USER, {
      status: RecordStatus.INACTIVE,
    });

    expect(result.status).toBe(RecordStatus.INACTIVE);
    expect(result.balanceMinor).toBe(1500);
  });
});
