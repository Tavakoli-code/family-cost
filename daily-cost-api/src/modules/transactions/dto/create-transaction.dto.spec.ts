import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { CreateTransactionDto } from './create-transaction.dto';

const W1 = '00000000-0000-4000-8000-0000000000a1';
const W2 = '00000000-0000-4000-8000-0000000000a2';
const C1 = '00000000-0000-4000-8000-0000000000c1';

const expense = {
  type: 'EXPENSE',
  walletId: W1,
  categoryId: C1,
  amountMinor: 45000,
  occurredAt: '2026-12-04T09:30:00+04:30',
};
const transfer = {
  type: 'TRANSFER',
  walletId: W1,
  toWalletId: W2,
  amountMinor: 5000,
  occurredAt: '2026-12-04T09:30:00Z',
};

const run = (body: unknown) =>
  createValidationPipe().transform(body, {
    type: 'body',
    metatype: CreateTransactionDto,
  });

async function failure(body: unknown): Promise<AppException> {
  try {
    await run(body);
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected validation to fail');
}

const fields = (e: AppException) =>
  (e.details as { field: string }[]).map((d) => d.field);

describe('CreateTransactionDto', () => {
  it('accepts an expense, an income and a transfer', async () => {
    await expect(run(expense)).resolves.toBeDefined();
    await expect(run({ ...expense, type: 'INCOME' })).resolves.toBeDefined();
    await expect(run(transfer)).resolves.toBeDefined();
  });

  it('leaves the rules between fields to the service (a category-less expense passes here)', async () => {
    const { categoryId: _ignored, ...withoutCategory } = expense;
    await expect(run(withoutCategory)).resolves.toBeDefined();
  });

  describe('type', () => {
    it.each([
      ['missing', undefined],
      ['lowercase', 'expense'],
      ['unknown', 'REFUND'],
      ['null', null],
    ])('rejects a type that is %s', async (_label, type) => {
      expect(fields(await failure({ ...expense, type }))).toEqual(['type']);
    });
  });

  describe('ids', () => {
    it('lowercases uuids, so they match the database', async () => {
      const dto = (await run({
        ...transfer,
        walletId: W1.toUpperCase(),
        toWalletId: W2.toUpperCase(),
      })) as CreateTransactionDto;
      expect(dto.walletId).toBe(W1);
      expect(dto.toWalletId).toBe(W2);
    });

    it.each(['walletId', 'toWalletId', 'categoryId'])(
      'rejects a %s that is not a uuid',
      async (field) => {
        expect(fields(await failure({ ...expense, [field]: 'abc' }))).toEqual([
          field,
        ]);
      },
    );

    it.each(['toWalletId', 'categoryId'])(
      'rejects an explicit null for %s',
      async (field) => {
        expect(fields(await failure({ ...expense, [field]: null }))).toEqual([
          field,
        ]);
      },
    );

    it('requires walletId', async () => {
      const { walletId: _ignored, ...body } = expense;
      expect(fields(await failure(body))).toEqual(['walletId']);
    });
  });

  describe('amountMinor', () => {
    it.each([1, 45000, 2_000_000_000])('accepts %p', async (amountMinor) => {
      expect(
        ((await run({ ...expense, amountMinor })) as CreateTransactionDto)
          .amountMinor,
      ).toBe(amountMinor);
    });

    it.each([
      ['zero', 0],
      ['negative', -5],
      ['a fraction', 1.5],
      ['a string', '100'],
      ['over the limit', 2_000_000_001],
      ['null', null],
      ['missing', undefined],
    ])('rejects an amount that is %s', async (_label, amountMinor) => {
      expect(fields(await failure({ ...expense, amountMinor }))).toEqual([
        'amountMinor',
      ]);
    });
  });

  describe('occurredAt', () => {
    it.each([
      '2026-12-04T09:30:00Z',
      '2026-12-04T09:30:00.123Z',
      '2026-12-04T09:30:00+04:30',
      '2026-12-04T09:30:00-05:00',
    ])('accepts %s', async (occurredAt) => {
      expect(
        ((await run({ ...expense, occurredAt })) as CreateTransactionDto)
          .occurredAt,
      ).toBe(occurredAt);
    });

    it.each([
      ['missing', undefined],
      ['empty', ''],
      ['a date without a time', '2026-12-04'],
      ['a time without a time zone', '2026-12-04T09:30:00'],
      ['without seconds', '2026-12-04T09:30Z'],
      ['a space instead of T', '2026-12-04 09:30:00Z'],
      ['an impossible date', '2026-02-30T10:00:00Z'],
      ['a local format', '04/12/2026'],
      ['four fraction digits', '2026-12-04T09:30:00.1234Z'],
      ['a timestamp', 1796000000],
      ['null', null],
    ])('rejects a value that is %s', async (_label, occurredAt) => {
      expect(fields(await failure({ ...expense, occurredAt }))).toContain(
        'occurredAt',
      );
    });
  });

  describe('note', () => {
    it('is optional', async () => {
      expect(
        ((await run(expense)) as CreateTransactionDto).note,
      ).toBeUndefined();
    });

    it('trims, unifies line endings and keeps several lines', async () => {
      const dto = (await run({
        ...expense,
        note: '  line one\r\nline\ttwo  ',
      })) as CreateTransactionDto;
      expect(dto.note).toBe('line one\nline\ttwo');
    });

    it('treats a blank note as no note', async () => {
      expect(
        ((await run({ ...expense, note: '   ' })) as CreateTransactionDto).note,
      ).toBeUndefined();
    });

    it.each(['سبزیجات و نان', 'سبزیجات او ډوډۍ', 'می\u200cخرم'])(
      'accepts the Dari or Pashto note %p',
      async (note) => {
        expect(
          ((await run({ ...expense, note })) as CreateTransactionDto).note,
        ).toBe(note);
      },
    );

    it('accepts exactly 500 characters and rejects 501', async () => {
      await expect(
        run({ ...expense, note: 'a'.repeat(500) }),
      ).resolves.toBeDefined();
      expect(
        fields(await failure({ ...expense, note: 'a'.repeat(501) })),
      ).toEqual(['note']);
    });

    it.each([
      ['a control character', 'a\u0007b'],
      ['a null character', 'a\u0000b'],
      ['a number', 5],
      ['null', null],
    ])('rejects a note with %s', async (_label, note) => {
      expect(fields(await failure({ ...expense, note }))).toEqual(['note']);
    });
  });

  it.each([
    'familyId',
    'createdBy',
    'updatedBy',
    'status',
    'version',
    'id',
    'deletedAt',
  ])('rejects the field %s: it cannot be set by the client', async (field) => {
    expect(fields(await failure({ ...expense, [field]: 'x' }))).toEqual([
      field,
    ]);
  });
});
