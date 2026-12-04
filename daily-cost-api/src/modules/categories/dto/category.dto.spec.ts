import type { Type } from '@nestjs/common';
import { AppException } from '../../../common/exceptions/app.exception';
import { createValidationPipe } from '../../../common/pipes/app-validation.pipe';
import { CreateCategoryDto } from './create-category.dto';
import { ListCategoriesQueryDto } from './list-categories.query';
import { UpdateCategoryDto } from './update-category.dto';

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

describe('CreateCategoryDto', () => {
  it('accepts a type and a name; the icon is optional', async () => {
    const dto = (await run(CreateCategoryDto, {
      type: 'EXPENSE',
      name: 'Gym',
    })) as CreateCategoryDto;
    expect(dto).toMatchObject({ type: 'EXPENSE', name: 'Gym' });
    expect(dto.icon).toBeUndefined();
  });

  it.each(['INCOME', 'EXPENSE'])('accepts type %s', async (type) => {
    expect(
      ((await run(CreateCategoryDto, { type, name: 'X' })) as CreateCategoryDto)
        .type,
    ).toBe(type);
  });

  it.each([
    ['missing', undefined],
    ['lowercase', 'income'],
    ['unknown', 'TRANSFER'],
    ['null', null],
  ])('rejects a type that is %s', async (_label, type) => {
    expect(
      fields(await failure(CreateCategoryDto, { type, name: 'X' })),
    ).toEqual(['type']);
  });

  it('trims the name and collapses inner whitespace', async () => {
    const dto = (await run(CreateCategoryDto, {
      type: 'EXPENSE',
      name: '  Dental \t  care\n',
    })) as CreateCategoryDto;
    expect(dto.name).toBe('Dental care');
  });

  it.each(['ورزش', 'روغتیا', 'خوراک و نوشیدنی', 'می\u200cخرم', 'Fun 2'])(
    'accepts the Dari, Pashto or English name %p unchanged',
    async (name) => {
      expect(
        (
          (await run(CreateCategoryDto, {
            type: 'EXPENSE',
            name,
          })) as CreateCategoryDto
        ).name,
      ).toBe(name);
    },
  );

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
    ['61 characters', 'a'.repeat(61)],
    ['a control character', 'Gym\u0000'],
    ['a number', 5],
    ['null', null],
    ['missing', undefined],
  ])('rejects a name that is %s', async (_label, name) => {
    expect(
      fields(await failure(CreateCategoryDto, { type: 'EXPENSE', name })),
    ).toEqual(['name']);
  });

  it('accepts a name of exactly 60 characters', async () => {
    await expect(
      run(CreateCategoryDto, { type: 'EXPENSE', name: 'a'.repeat(60) }),
    ).resolves.toBeDefined();
  });

  it.each([
    'fitness_center',
    'restaurant',
    '10k',
    'a',
    'health_and_safety',
    'a'.repeat(40),
  ])('accepts the icon %p', async (icon) => {
    expect(
      (
        (await run(CreateCategoryDto, {
          type: 'EXPENSE',
          name: 'X',
          icon,
        })) as CreateCategoryDto
      ).icon,
    ).toBe(icon);
  });

  it.each([
    ['uppercase', 'Fitness'],
    ['a space', 'fitness center'],
    ['a dash', 'fitness-center'],
    ['empty', ''],
    ['41 characters', 'a'.repeat(41)],
    ['a number', 7],
    ['null', null],
  ])('rejects an icon that is %s', async (_label, icon) => {
    expect(
      fields(
        await failure(CreateCategoryDto, { type: 'EXPENSE', name: 'X', icon }),
      ),
    ).toEqual(['icon']);
  });

  it('rejects unknown fields: nameKey, status, sortOrder, familyId', async () => {
    for (const extra of ['nameKey', 'status', 'sortOrder', 'familyId']) {
      expect(
        fields(
          await failure(CreateCategoryDto, {
            type: 'EXPENSE',
            name: 'X',
            [extra]: 'x',
          }),
        ),
      ).toEqual([extra]);
    }
  });
});

describe('UpdateCategoryDto', () => {
  it('accepts an empty body', async () => {
    await expect(run(UpdateCategoryDto, {})).resolves.toBeDefined();
  });

  it('accepts every field', async () => {
    const dto = (await run(UpdateCategoryDto, {
      name: ' New  name ',
      icon: 'sports_esports',
      status: 'INACTIVE',
    })) as UpdateCategoryDto;
    expect(dto).toMatchObject({
      name: 'New name',
      icon: 'sports_esports',
      status: 'INACTIVE',
    });
  });

  it('keeps null for name (reset to the translated name) and for icon (remove it)', async () => {
    const dto = (await run(UpdateCategoryDto, {
      name: null,
      icon: null,
    })) as UpdateCategoryDto;
    expect(dto.name).toBeNull();
    expect(dto.icon).toBeNull();
  });

  it.each(['ACTIVE', 'INACTIVE'])('accepts status %s', async (status) => {
    expect(
      ((await run(UpdateCategoryDto, { status })) as UpdateCategoryDto).status,
    ).toBe(status);
  });

  it.each([
    ['name', ''],
    ['name', '   '],
    ['name', 'a'.repeat(61)],
    ['name', 'Gym\u0000'],
    ['name', 5],
    ['icon', 'Fitness'],
    ['icon', 'a b'],
    ['icon', ''],
    ['icon', 'a'.repeat(41)],
    ['status', 'ARCHIVED'],
    ['status', 'inactive'],
    ['status', null],
  ])('rejects %s = %p', async (field, value) => {
    expect(
      fields(await failure(UpdateCategoryDto, { [field]: value })),
    ).toEqual([field]);
  });

  it('cannot change the type, the translation key or the order', async () => {
    for (const extra of ['type', 'nameKey', 'sortOrder']) {
      expect(
        fields(await failure(UpdateCategoryDto, { [extra]: 'x' })),
      ).toEqual([extra]);
    }
  });
});

describe('ListCategoriesQueryDto', () => {
  it('accepts no query', async () => {
    const dto = (await run(
      ListCategoriesQueryDto,
      {},
      'query',
    )) as ListCategoriesQueryDto;
    expect(dto.type).toBeUndefined();
    expect(dto.includeArchived).toBeUndefined();
  });

  it.each(['INCOME', 'EXPENSE'])('reads type=%s', async (type) => {
    expect(
      (
        (await run(
          ListCategoriesQueryDto,
          { type },
          'query',
        )) as ListCategoriesQueryDto
      ).type,
    ).toBe(type);
  });

  it.each(['income', 'OTHER', ''])('rejects type=%p', async (type) => {
    expect(
      fields(await failure(ListCategoriesQueryDto, { type }, 'query')),
    ).toEqual(['type']);
  });

  it.each([
    ['true', true],
    ['false', false],
  ])('reads includeArchived=%s', async (raw, parsed) => {
    const dto = (await run(
      ListCategoriesQueryDto,
      { includeArchived: raw },
      'query',
    )) as ListCategoriesQueryDto;
    expect(dto.includeArchived).toBe(parsed);
  });

  it.each(['yes', '1', 'TRUE', ''])(
    'rejects includeArchived=%p',
    async (raw) => {
      expect(
        fields(
          await failure(
            ListCategoriesQueryDto,
            { includeArchived: raw },
            'query',
          ),
        ),
      ).toEqual(['includeArchived']);
    },
  );
});
