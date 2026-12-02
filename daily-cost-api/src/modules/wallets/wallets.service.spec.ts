import { Logger } from '@nestjs/common';
import { Prisma, RecordStatus, WalletType } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { WalletsService } from './wallets.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const WALLET = '00000000-0000-4000-8000-0000000000a1';
const USER = 'user-admin';

const row = (over: Record<string, unknown> = {}) => ({
  id: WALLET,
  name: 'Home cash',
  type: WalletType.CASH,
  openingBalanceMinor: 500_000,
  status: RecordStatus.ACTIVE,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
  creator: { id: 'user-owner', fullName: 'Ali Ahmadi' },
  ...over,
});

function setup() {
  const tx = {
    $queryRaw: jest.fn(),
    transaction: { count: jest.fn() },
    wallet: { update: jest.fn() },
  };
  const prisma = {
    wallet: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  // Balances come from WalletBalancesService (tested on its own): none recorded here.
  const balances = { getTotals: jest.fn().mockResolvedValue(new Map()) };
  return {
    prisma,
    tx,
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

const p2025 = () =>
  new Prisma.PrismaClientKnownRequestError('not found', {
    code: 'P2025',
    clientVersion: Prisma.prismaVersion.client,
  });

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('WalletsService.list', () => {
  it('lists the active, non-deleted wallets of the family by default', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([
      row(),
      row({ id: 'w2', name: 'Bank' }),
    ]);

    const result = await service.list(FAMILY);

    const args = prisma.wallet.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      familyId: FAMILY,
      deletedAt: null,
      status: RecordStatus.ACTIVE,
    });
    expect(args.orderBy).toEqual([{ status: 'asc' }, { createdAt: 'asc' }]);
    expect(result.map((w) => w.id)).toEqual([WALLET, 'w2']);
  });

  it('includes archived wallets on request but never deleted ones', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([]);
    await service.list(FAMILY, true);
    expect(prisma.wallet.findMany.mock.calls[0][0].where).toEqual({
      familyId: FAMILY,
      deletedAt: null,
    });
  });

  it('maps rows to the response shape and selects no private fields', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findMany.mockResolvedValue([row()]);

    const [wallet] = await service.list(FAMILY);

    expect(wallet).toEqual({
      id: WALLET,
      name: 'Home cash',
      type: WalletType.CASH,
      openingBalanceMinor: 500_000,
      balanceMinor: 500_000,
      status: RecordStatus.ACTIVE,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      createdBy: { id: 'user-owner', fullName: 'Ali Ahmadi' },
    });
    expect(
      JSON.stringify(prisma.wallet.findMany.mock.calls[0][0].select),
    ).not.toMatch(/email|passwordHash/);
  });
});

describe('WalletsService.get', () => {
  it('returns one wallet of this family', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());

    expect((await service.get(FAMILY, WALLET)).id).toBe(WALLET);
    expect(prisma.wallet.findFirst.mock.calls[0][0].where).toEqual({
      id: WALLET,
      familyId: FAMILY,
      deletedAt: null,
    });
  });

  it('answers 404 WALLET_NOT_FOUND for an unknown, deleted or foreign wallet', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    const error = await failure(service.get(FAMILY, WALLET));
    expect(error.code).toBe('WALLET_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
  });
});

describe('WalletsService.create', () => {
  it('creates a CASH wallet with a zero opening balance by default', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    prisma.wallet.create.mockResolvedValue(row({ openingBalanceMinor: 0 }));

    await service.create(FAMILY, USER, { name: 'Home cash' });

    expect(prisma.wallet.create.mock.calls[0][0].data).toEqual({
      familyId: FAMILY,
      name: 'Home cash',
      type: WalletType.CASH,
      openingBalanceMinor: 0,
      createdBy: USER,
    });
  });

  it('uses the given type and opening balance', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    prisma.wallet.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, {
      name: 'Savings',
      type: WalletType.SAVINGS,
      openingBalanceMinor: 1_000_000,
    });

    expect(prisma.wallet.create.mock.calls[0][0].data).toMatchObject({
      type: WalletType.SAVINGS,
      openingBalanceMinor: 1_000_000,
    });
  });

  it('checks the name case-insensitively among the non-deleted wallets of the family', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    prisma.wallet.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, { name: 'Home cash' });

    expect(prisma.wallet.findFirst).toHaveBeenCalledWith({
      where: {
        familyId: FAMILY,
        deletedAt: null,
        name: { equals: 'Home cash', mode: 'insensitive' },
      },
      select: { id: true },
    });
  });

  it('answers 409 WALLET_NAME_TAKEN and creates nothing when the name exists', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue({ id: 'other' });

    const error = await failure(
      service.create(FAMILY, USER, { name: 'home CASH' }),
    );

    expect(error.code).toBe('WALLET_NAME_TAKEN');
    expect(error.getStatus()).toBe(409);
    expect(error.details).toEqual({ fields: ['name'] });
    expect(prisma.wallet.create).not.toHaveBeenCalled();
  });

  it('logs ids only: no name and no amount', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);
    prisma.wallet.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, {
      name: 'Home cash',
      openingBalanceMinor: 500_000,
    });

    const line = log.mock.calls[0][0] as string;
    expect(line).toContain(WALLET);
    expect(line).not.toContain('Home cash');
    expect(line).not.toContain('500000');
  });
});

describe('WalletsService.update', () => {
  it('changes only the fields that were sent', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.wallet.update.mockResolvedValue(row({ name: 'Household cash' }));

    const result = await service.update(FAMILY, WALLET, USER, {
      name: 'Household cash',
    });

    expect(prisma.wallet.update).toHaveBeenCalledWith({
      where: { id: WALLET, familyId: FAMILY, deletedAt: null },
      data: { name: 'Household cash' },
      select: expect.any(Object),
    });
    expect(result.name).toBe('Household cash');
  });

  it('updates type, status and opening balance together', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());
    prisma.wallet.update.mockResolvedValue(row());

    await service.update(FAMILY, WALLET, USER, {
      type: WalletType.SAVINGS,
      status: RecordStatus.INACTIVE,
      openingBalanceMinor: 100,
    });

    expect(prisma.wallet.update.mock.calls[0][0].data).toEqual({
      type: WalletType.SAVINGS,
      status: RecordStatus.INACTIVE,
      openingBalanceMinor: 100,
    });
  });

  it('archives and restores through status without a name check', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());
    prisma.wallet.update.mockResolvedValue(
      row({ status: RecordStatus.INACTIVE }),
    );

    const result = await service.update(FAMILY, WALLET, USER, {
      status: RecordStatus.INACTIVE,
    });

    expect(result.status).toBe(RecordStatus.INACTIVE);
    expect(prisma.wallet.findFirst).toHaveBeenCalledTimes(1); // only the existence check
  });

  it('does nothing for an empty body and returns the wallet unchanged', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());

    const result = await service.update(FAMILY, WALLET, USER, {});

    expect(result.id).toBe(WALLET);
    expect(prisma.wallet.update).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('allows renaming a wallet to its own name in another case (excludes itself from the check)', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.wallet.update.mockResolvedValue(row({ name: 'HOME CASH' }));

    await service.update(FAMILY, WALLET, USER, { name: 'HOME CASH' });

    expect(prisma.wallet.findFirst.mock.calls[1][0].where).toEqual({
      familyId: FAMILY,
      deletedAt: null,
      name: { equals: 'HOME CASH', mode: 'insensitive' },
      id: { not: WALLET },
    });
  });

  it('answers 409 WALLET_NAME_TAKEN when another wallet has that name', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce({ id: 'other' });

    const error = await failure(
      service.update(FAMILY, WALLET, USER, { name: 'Bank' }),
    );

    expect(error.code).toBe('WALLET_NAME_TAKEN');
    expect(prisma.wallet.update).not.toHaveBeenCalled();
  });

  it('answers 404 before looking at the name when the wallet does not exist', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(null);

    const error = await failure(
      service.update(FAMILY, WALLET, USER, { name: 'Bank' }),
    );

    expect(error.code).toBe('WALLET_NOT_FOUND');
    expect(prisma.wallet.findFirst).toHaveBeenCalledTimes(1);
  });

  it('answers 404 when the wallet was deleted while the update ran', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());
    prisma.wallet.update.mockRejectedValue(p2025());

    expect(
      (
        await failure(
          service.update(FAMILY, WALLET, USER, { type: WalletType.BANK }),
        )
      ).code,
    ).toBe('WALLET_NOT_FOUND');
  });

  it('rethrows other database errors', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst.mockResolvedValue(row());
    prisma.wallet.update.mockRejectedValue(new Error('connection lost'));
    await expect(
      service.update(FAMILY, WALLET, USER, { type: WalletType.BANK }),
    ).rejects.toThrow('connection lost');
  });

  it('logs the field names but not the values', async () => {
    const { prisma, service } = setup();
    prisma.wallet.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.wallet.update.mockResolvedValue(row());

    await service.update(FAMILY, WALLET, USER, {
      name: 'Secret name',
      openingBalanceMinor: 123_456,
    });

    const line = log.mock.calls[0][0] as string;
    expect(line).toContain('fields: name, openingBalanceMinor');
    expect(line).not.toContain('Secret name');
    expect(line).not.toContain('123456');
  });
});

describe('WalletsService.remove', () => {
  const emptyWallet = (tx: ReturnType<typeof setup>['tx']) => {
    tx.$queryRaw.mockResolvedValue([{ id: WALLET }]);
    tx.transaction.count.mockResolvedValue(0);
    tx.wallet.update.mockResolvedValue({});
  };

  it('soft-deletes a wallet without transactions', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);

    expect(await service.remove(FAMILY, WALLET, USER)).toEqual({
      success: true,
    });
    expect(tx.wallet.update).toHaveBeenCalledWith({
      where: { id: WALLET },
      data: { deletedAt: expect.any(Date) },
    });
  });

  it('does everything inside one transaction', async () => {
    const { prisma, tx, service } = setup();
    emptyWallet(tx);
    await service.remove(FAMILY, WALLET, USER);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it('locks the wallet row of this family before checking', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);

    await service.remove(FAMILY, WALLET, USER);

    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    const sql = strings.join('?');
    expect(sql).toContain('FROM wallets');
    expect(sql).toContain('deleted_at IS NULL');
    expect(sql).toContain('FOR UPDATE');
    expect(values).toEqual([WALLET, FAMILY]);
  });

  it('counts non-deleted transactions that use the wallet as source or as transfer target', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);

    await service.remove(FAMILY, WALLET, USER);

    expect(tx.transaction.count).toHaveBeenCalledWith({
      where: {
        deletedAt: null,
        OR: [{ walletId: WALLET }, { toWalletId: WALLET }],
      },
    });
  });

  it('refuses a wallet with transactions: 409 WALLET_HAS_TRANSACTIONS with the count', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);
    tx.transaction.count.mockResolvedValue(12);

    const error = await failure(service.remove(FAMILY, WALLET, USER));

    expect(error.code).toBe('WALLET_HAS_TRANSACTIONS');
    expect(error.getStatus()).toBe(409);
    expect(error.details).toEqual({ transactionCount: 12 });
    expect(tx.wallet.update).not.toHaveBeenCalled();
  });

  it('answers 404 when the wallet is missing, deleted or belongs to another family', async () => {
    const { tx, service } = setup();
    tx.$queryRaw.mockResolvedValue([]);

    const error = await failure(service.remove(FAMILY, WALLET, USER));

    expect(error.code).toBe('WALLET_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
    expect(tx.transaction.count).not.toHaveBeenCalled();
    expect(tx.wallet.update).not.toHaveBeenCalled();
  });

  it('logs the deletion by id only', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);
    await service.remove(FAMILY, WALLET, USER);
    expect(log.mock.calls[0][0]).toContain(WALLET);
  });

  it('does not log a refused deletion', async () => {
    const { tx, service } = setup();
    emptyWallet(tx);
    tx.transaction.count.mockResolvedValue(1);
    await failure(service.remove(FAMILY, WALLET, USER));
    expect(log).not.toHaveBeenCalled();
  });
});
