import type { Type } from '@nestjs/common';
import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { CreateWalletDto } from './create-wallet.dto';
import { ListWalletsQueryDto } from './list-wallets.query';
import { UpdateWalletDto } from './update-wallet.dto';

const run = (metatype: Type, body: unknown, type: 'body' | 'query' = 'body') =>
  createValidationPipe().transform(body, { type, metatype });

async function failure(
  metatype: Type,
  body: unknown,
  type: 'body' | 'query' = 'body',
) {
  try {
    await run(metatype, body, type);
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected validation to fail');
}

const fields = (e: AppException) =>
  (e.details as { field: string }[]).map((d) => d.field);

describe('CreateWalletDto', () => {
  it('accepts just a name; the defaults apply in the service', async () => {
    const dto = (await run(CreateWalletDto, {
      name: 'Cash',
    })) as CreateWalletDto;
    expect(dto.type).toBeUndefined();
    expect(dto.openingBalanceMinor).toBeUndefined();
  });

  it('trims the name and collapses inner whitespace', async () => {
    const dto = (await run(CreateWalletDto, {
      name: '  Home \t  cash\n',
    })) as CreateWalletDto;
    expect(dto.name).toBe('Home cash');
  });

  it.each(['نقدی خانه', 'پیسې', 'کیف پول', 'می\u200cخرم', 'Bank 2'])(
    'accepts the Dari, Pashto or English name %p unchanged',
    async (name) => {
      expect(
        ((await run(CreateWalletDto, { name })) as CreateWalletDto).name,
      ).toBe(name);
    },
  );

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['61 characters', 'a'.repeat(61)],
    ['a control character', 'Cash\u0000'],
    ['a bell character', 'Ca\u0007sh'],
    ['a number', 123],
    ['null', null],
  ])('rejects a name that is %s', async (_label, name) => {
    expect(fields(await failure(CreateWalletDto, { name }))).toEqual(['name']);
  });

  it('accepts a name of exactly 60 characters', async () => {
    await expect(
      run(CreateWalletDto, { name: 'a'.repeat(60) }),
    ).resolves.toBeDefined();
  });

  it('rejects a missing name', async () => {
    expect(fields(await failure(CreateWalletDto, {}))).toEqual(['name']);
  });

  it.each(['CASH', 'BANK', 'MOBILE_MONEY', 'SAVINGS'])(
    'accepts type %s',
    async (type) => {
      expect(
        ((await run(CreateWalletDto, { name: 'W', type })) as CreateWalletDto)
          .type,
      ).toBe(type);
    },
  );

  it.each([
    ['lowercase', 'cash'],
    ['unknown', 'CRYPTO'],
    ['null', null],
  ])('rejects a type that is %s', async (_label, type) => {
    expect(fields(await failure(CreateWalletDto, { name: 'W', type }))).toEqual(
      ['type'],
    );
  });

  it.each([0, 1, 500000, 2_000_000_000])(
    'accepts openingBalanceMinor %p',
    async (value) => {
      const dto = (await run(CreateWalletDto, {
        name: 'W',
        openingBalanceMinor: value,
      })) as CreateWalletDto;
      expect(dto.openingBalanceMinor).toBe(value);
    },
  );

  it.each([
    ['negative', -1],
    ['a fraction', 1.5],
    ['a string', '100'],
    ['over the limit', 2_000_000_001],
    ['null', null],
  ])('rejects an opening balance that is %s', async (_label, value) => {
    expect(
      fields(
        await failure(CreateWalletDto, {
          name: 'W',
          openingBalanceMinor: value,
        }),
      ),
    ).toEqual(['openingBalanceMinor']);
  });

  it('rejects unknown fields (status, createdBy, familyId)', async () => {
    for (const extra of ['status', 'createdBy', 'familyId']) {
      expect(
        fields(await failure(CreateWalletDto, { name: 'W', [extra]: 'x' })),
      ).toEqual([extra]);
    }
  });
});

describe('UpdateWalletDto', () => {
  it('accepts an empty body', async () => {
    await expect(run(UpdateWalletDto, {})).resolves.toBeDefined();
  });

  it('accepts every field', async () => {
    const dto = (await run(UpdateWalletDto, {
      name: ' New  name ',
      type: 'SAVINGS',
      status: 'INACTIVE',
      openingBalanceMinor: 100,
    })) as UpdateWalletDto;
    expect(dto).toMatchObject({
      name: 'New name',
      type: 'SAVINGS',
      status: 'INACTIVE',
      openingBalanceMinor: 100,
    });
  });

  it.each(['ACTIVE', 'INACTIVE'])('accepts status %s', async (status) => {
    expect(
      ((await run(UpdateWalletDto, { status })) as UpdateWalletDto).status,
    ).toBe(status);
  });

  it.each([
    ['name', ''],
    ['name', 'a'.repeat(61)],
    ['type', 'CRYPTO'],
    ['status', 'ARCHIVED'],
    ['status', 'inactive'],
    ['openingBalanceMinor', -5],
    ['openingBalanceMinor', 0.5],
    ['openingBalanceMinor', 2_000_000_001],
  ])('rejects %s = %p', async (field, value) => {
    expect(fields(await failure(UpdateWalletDto, { [field]: value }))).toEqual([
      field,
    ]);
  });

  it.each(['name', 'type', 'status', 'openingBalanceMinor'])(
    'rejects an explicit null for %s instead of ignoring it',
    async (field) => {
      expect(fields(await failure(UpdateWalletDto, { [field]: null }))).toEqual(
        [field],
      );
    },
  );

  it('rejects unknown fields', async () => {
    expect(fields(await failure(UpdateWalletDto, { createdBy: 'x' }))).toEqual([
      'createdBy',
    ]);
  });
});

describe('ListWalletsQueryDto', () => {
  it('accepts no query', async () => {
    const dto = (await run(
      ListWalletsQueryDto,
      {},
      'query',
    )) as ListWalletsQueryDto;
    expect(dto.includeArchived).toBeUndefined();
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('reads includeArchived=%s', async (raw, parsed) => {
    const dto = (await run(
      ListWalletsQueryDto,
      { includeArchived: raw },
      'query',
    )) as ListWalletsQueryDto;
    expect(dto.includeArchived).toBe(parsed);
  });

  it.each(['yes', '1', 'TRUE', ''])(
    'rejects includeArchived=%p',
    async (raw) => {
      expect(
        fields(
          await failure(ListWalletsQueryDto, { includeArchived: raw }, 'query'),
        ),
      ).toEqual(['includeArchived']);
    },
  );
});
