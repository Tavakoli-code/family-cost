import { Logger } from '@nestjs/common';
import { CategoryType, RecordStatus } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { CategoriesService } from './categories.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const CAT = '00000000-0000-4000-8000-0000000000c1';
const USER = 'user-admin';

const row = (over: Record<string, unknown> = {}) => ({
  id: CAT,
  type: CategoryType.EXPENSE,
  name: 'Gym',
  nameKey: null,
  icon: 'fitness_center',
  sortOrder: 13,
  status: RecordStatus.ACTIVE,
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
  ...over,
});

/** A default category: translated name, no override. */
const defaultRow = (over: Record<string, unknown> = {}) =>
  row({
    name: null,
    nameKey: 'category.expense.food',
    icon: 'restaurant',
    sortOrder: 0,
    ...over,
  });

function setup() {
  const prisma = {
    category: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
      aggregate: jest.fn().mockResolvedValue({ _max: { sortOrder: null } }),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  return { prisma, service: new CategoriesService(prisma as never) };
}

async function failure(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected a rejection');
}

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('CategoriesService.list', () => {
  it('lists the active categories of the family by default, in a stable order', async () => {
    const { prisma, service } = setup();
    prisma.category.findMany.mockResolvedValue([
      row(),
      defaultRow({ id: 'c2' }),
    ]);

    const result = await service.list(FAMILY);

    const args = prisma.category.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      familyId: FAMILY,
      status: RecordStatus.ACTIVE,
    });
    expect(args.orderBy).toEqual([
      { status: 'asc' },
      { type: 'asc' },
      { sortOrder: 'asc' },
      { createdAt: 'asc' },
    ]);
    expect(result.map((c) => c.id)).toEqual([CAT, 'c2']);
  });

  it('filters by type', async () => {
    const { prisma, service } = setup();
    prisma.category.findMany.mockResolvedValue([]);
    await service.list(FAMILY, { type: CategoryType.INCOME });
    expect(prisma.category.findMany.mock.calls[0][0].where).toEqual({
      familyId: FAMILY,
      type: CategoryType.INCOME,
      status: RecordStatus.ACTIVE,
    });
  });

  it('includes archived categories on request', async () => {
    const { prisma, service } = setup();
    prisma.category.findMany.mockResolvedValue([]);
    await service.list(FAMILY, { includeArchived: true });
    expect(prisma.category.findMany.mock.calls[0][0].where).toEqual({
      familyId: FAMILY,
    });
  });

  it('combines both filters', async () => {
    const { prisma, service } = setup();
    prisma.category.findMany.mockResolvedValue([]);
    await service.list(FAMILY, {
      type: CategoryType.EXPENSE,
      includeArchived: true,
    });
    expect(prisma.category.findMany.mock.calls[0][0].where).toEqual({
      familyId: FAMILY,
      type: CategoryType.EXPENSE,
    });
  });

  it('marks default categories (translation key, no name) and custom ones', async () => {
    const { prisma, service } = setup();
    prisma.category.findMany.mockResolvedValue([
      row(),
      defaultRow({ id: 'c2' }),
    ]);

    const [custom, builtIn] = await service.list(FAMILY);

    expect(custom).toMatchObject({
      name: 'Gym',
      nameKey: null,
      isDefault: false,
    });
    expect(builtIn).toMatchObject({
      name: null,
      nameKey: 'category.expense.food',
      icon: 'restaurant',
      isDefault: true,
    });
  });
});

describe('CategoriesService.get', () => {
  it('returns one category of this family, archived or not', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(
      row({ status: RecordStatus.INACTIVE }),
    );

    const result = await service.get(FAMILY, CAT);

    expect(result.status).toBe(RecordStatus.INACTIVE);
    expect(prisma.category.findFirst.mock.calls[0][0].where).toEqual({
      id: CAT,
      familyId: FAMILY,
    });
  });

  it('answers 404 CATEGORY_NOT_FOUND for an unknown or foreign category', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    const error = await failure(service.get(FAMILY, CAT));
    expect(error.code).toBe('CATEGORY_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
  });
});

describe('CategoriesService.create', () => {
  it('creates a custom category: a name, no translation key, at the end of its type', async () => {
    const { prisma, service } = setup();
    prisma.category.aggregate.mockResolvedValue({ _max: { sortOrder: 12 } });
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row());

    const result = await service.create(FAMILY, USER, {
      type: CategoryType.EXPENSE,
      name: 'Gym',
      icon: 'fitness_center',
    });

    expect(prisma.category.create.mock.calls[0][0].data).toEqual({
      familyId: FAMILY,
      type: CategoryType.EXPENSE,
      name: 'Gym',
      icon: 'fitness_center',
      sortOrder: 13,
    });
    expect(result).toMatchObject({
      name: 'Gym',
      nameKey: null,
      isDefault: false,
    });
  });

  it('starts at sortOrder 0 for the first category of a type and stores no icon when none is given', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row({ icon: null, sortOrder: 0 }));

    await service.create(FAMILY, USER, {
      type: CategoryType.INCOME,
      name: 'Freelance',
    });

    expect(prisma.category.create.mock.calls[0][0].data).toEqual({
      familyId: FAMILY,
      type: CategoryType.INCOME,
      name: 'Freelance',
      icon: null,
      sortOrder: 0,
    });
  });

  it('counts and orders within the same family and type', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, {
      type: CategoryType.INCOME,
      name: 'X',
    });

    expect(prisma.category.count).toHaveBeenCalledWith({
      where: { familyId: FAMILY, type: CategoryType.INCOME },
    });
    expect(prisma.category.aggregate).toHaveBeenCalledWith({
      where: { familyId: FAMILY, type: CategoryType.INCOME },
      _max: { sortOrder: true },
    });
  });

  it('checks the name among the active categories of the same type, ignoring case', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, {
      type: CategoryType.INCOME,
      name: 'Gym',
    });

    expect(prisma.category.findFirst).toHaveBeenCalledWith({
      where: {
        familyId: FAMILY,
        type: CategoryType.INCOME,
        status: RecordStatus.ACTIVE,
        name: { equals: 'Gym', mode: 'insensitive' },
      },
      select: { id: true },
    });
  });

  it('answers 409 CATEGORY_NAME_TAKEN and creates nothing when the name is taken', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue({ id: 'other' });

    const error = await failure(
      service.create(FAMILY, USER, { type: CategoryType.EXPENSE, name: 'GYM' }),
    );

    expect(error.code).toBe('CATEGORY_NAME_TAKEN');
    expect(error.getStatus()).toBe(409);
    expect(error.details).toEqual({ fields: ['name'] });
    expect(prisma.category.create).not.toHaveBeenCalled();
  });

  it('allows the 100th category of a type and refuses the 101st (409 CATEGORY_LIMIT_REACHED)', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row());

    prisma.category.count.mockResolvedValue(99);
    await expect(
      service.create(FAMILY, USER, {
        type: CategoryType.EXPENSE,
        name: 'No. 100',
      }),
    ).resolves.toBeDefined();

    prisma.category.count.mockResolvedValue(100);
    prisma.category.findFirst.mockClear();
    const error = await failure(
      service.create(FAMILY, USER, {
        type: CategoryType.EXPENSE,
        name: 'No. 101',
      }),
    );

    expect(error.code).toBe('CATEGORY_LIMIT_REACHED');
    expect(error.getStatus()).toBe(409);
    expect(error.details).toEqual({ limit: 100 });
    expect(prisma.category.findFirst).not.toHaveBeenCalled(); // refused before the name check
    expect(prisma.category.create).toHaveBeenCalledTimes(1);
  });

  it('logs ids only: no name', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);
    prisma.category.create.mockResolvedValue(row());

    await service.create(FAMILY, USER, {
      type: CategoryType.EXPENSE,
      name: 'Gym',
    });

    const line = log.mock.calls[0][0] as string;
    expect(line).toContain(CAT);
    expect(line).not.toContain('Gym');
  });
});

describe('CategoriesService.update', () => {
  const checkNameCall = (
    prisma: ReturnType<typeof setup>['prisma'],
    index = 1,
  ) => prisma.category.findFirst.mock.calls[index]?.[0];

  it('renames a custom category after checking the name', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(row({ name: 'Fitness' }));

    const result = await service.update(FAMILY, CAT, USER, { name: 'Fitness' });

    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: CAT, familyId: FAMILY },
      data: { name: 'Fitness' },
      select: expect.any(Object),
    });
    expect(result.name).toBe('Fitness');
  });

  it('renaming a default category sets only the name: its translation key stays', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(defaultRow())
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(defaultRow({ name: 'Groceries' }));

    const result = await service.update(FAMILY, CAT, USER, {
      name: 'Groceries',
    });

    expect(prisma.category.update.mock.calls[0][0].data).toEqual({
      name: 'Groceries',
    });
    expect(result).toMatchObject({
      name: 'Groceries',
      nameKey: 'category.expense.food',
      isDefault: true,
    });
  });

  it('name: null puts a default category back to its translated name, without a name check', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(
      defaultRow({ name: 'Groceries' }),
    );
    prisma.category.update.mockResolvedValue(defaultRow());

    const result = await service.update(FAMILY, CAT, USER, { name: null });

    expect(prisma.category.update.mock.calls[0][0].data).toEqual({
      name: null,
    });
    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      name: null,
      nameKey: 'category.expense.food',
    });
  });

  it('refuses name: null on a custom category (400 CATEGORY_NAME_REQUIRED)', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(row());

    const error = await failure(
      service.update(FAMILY, CAT, USER, { name: null }),
    );

    expect(error.code).toBe('CATEGORY_NAME_REQUIRED');
    expect(error.getStatus()).toBe(400);
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('changes and removes the icon without a name check', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(row());
    prisma.category.update.mockResolvedValue(row({ icon: 'sports_esports' }));

    await service.update(FAMILY, CAT, USER, { icon: 'sports_esports' });
    expect(prisma.category.update.mock.calls[0][0].data).toEqual({
      icon: 'sports_esports',
    });

    await service.update(FAMILY, CAT, USER, { icon: null });
    expect(prisma.category.update.mock.calls[1][0].data).toEqual({
      icon: null,
    });

    expect(prisma.category.findFirst).toHaveBeenCalledTimes(2); // one existence check per call
  });

  it('archives without a name check', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(row());
    prisma.category.update.mockResolvedValue(
      row({ status: RecordStatus.INACTIVE }),
    );

    const result = await service.update(FAMILY, CAT, USER, {
      status: RecordStatus.INACTIVE,
    });

    expect(result.status).toBe(RecordStatus.INACTIVE);
    expect(prisma.category.update.mock.calls[0][0].data).toEqual({
      status: RecordStatus.INACTIVE,
    });
    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
  });

  it('restoring an archived category checks that its name is still free (excluding itself)', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row({ status: RecordStatus.INACTIVE }))
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(row());

    await service.update(FAMILY, CAT, USER, { status: RecordStatus.ACTIVE });

    expect(checkNameCall(prisma).where).toEqual({
      familyId: FAMILY,
      type: CategoryType.EXPENSE,
      status: RecordStatus.ACTIVE,
      name: { equals: 'Gym', mode: 'insensitive' },
      id: { not: CAT },
    });
  });

  it('refuses to restore a category whose name was taken meanwhile (409)', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row({ status: RecordStatus.INACTIVE }))
      .mockResolvedValueOnce({ id: 'other' });

    const error = await failure(
      service.update(FAMILY, CAT, USER, { status: RecordStatus.ACTIVE }),
    );

    expect(error.code).toBe('CATEGORY_NAME_TAKEN');
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('restores a default category without a name check when it has no override', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(
      defaultRow({ status: RecordStatus.INACTIVE }),
    );
    prisma.category.update.mockResolvedValue(defaultRow());

    await service.update(FAMILY, CAT, USER, { status: RecordStatus.ACTIVE });

    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
  });

  it('renaming an archived category does not check the name: the check happens when it is restored', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(
      row({ status: RecordStatus.INACTIVE }),
    );
    prisma.category.update.mockResolvedValue(
      row({ name: 'Old gym', status: RecordStatus.INACTIVE }),
    );

    await service.update(FAMILY, CAT, USER, { name: 'Old gym' });

    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
  });

  it('renaming and archiving in one request does not check the name', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(row());
    prisma.category.update.mockResolvedValue(
      row({ name: 'X', status: RecordStatus.INACTIVE }),
    );

    await service.update(FAMILY, CAT, USER, {
      name: 'X',
      status: RecordStatus.INACTIVE,
    });

    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
  });

  it('renaming and restoring in one request checks the new name', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row({ status: RecordStatus.INACTIVE }))
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(row({ name: 'Fresh' }));

    await service.update(FAMILY, CAT, USER, {
      name: 'Fresh',
      status: RecordStatus.ACTIVE,
    });

    expect(checkNameCall(prisma).where.name).toEqual({
      equals: 'Fresh',
      mode: 'insensitive',
    });
  });

  it('renaming to its own name in another case is fine: the category excludes itself from the check', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(row({ name: 'GYM' }));

    await service.update(FAMILY, CAT, USER, { name: 'GYM' });

    expect(checkNameCall(prisma).where.id).toEqual({ not: CAT });
  });

  it("checks the name within the category's own type", async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row({ type: CategoryType.INCOME }))
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(
      row({ type: CategoryType.INCOME, name: 'Bonus' }),
    );

    await service.update(FAMILY, CAT, USER, { name: 'Bonus' });

    expect(checkNameCall(prisma).where.type).toBe(CategoryType.INCOME);
  });

  it('answers 409 CATEGORY_NAME_TAKEN when another active category has the name', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce({ id: 'other' });

    const error = await failure(
      service.update(FAMILY, CAT, USER, { name: 'Fun' }),
    );

    expect(error.code).toBe('CATEGORY_NAME_TAKEN');
    expect(prisma.category.update).not.toHaveBeenCalled();
  });

  it('does nothing for an empty body and returns the category unchanged', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(row());

    const result = await service.update(FAMILY, CAT, USER, {});

    expect(result.id).toBe(CAT);
    expect(prisma.category.update).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('answers 404 before anything else when the category does not exist', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst.mockResolvedValue(null);

    const error = await failure(
      service.update(FAMILY, CAT, USER, { name: null }),
    );

    expect(error.code).toBe('CATEGORY_NOT_FOUND');
    expect(prisma.category.findFirst).toHaveBeenCalledTimes(1);
  });

  it('logs the field names but not the values', async () => {
    const { prisma, service } = setup();
    prisma.category.findFirst
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(null);
    prisma.category.update.mockResolvedValue(row());

    await service.update(FAMILY, CAT, USER, {
      name: 'Secret name',
      icon: 'lock',
    });

    const line = log.mock.calls[0][0] as string;
    expect(line).toContain('fields: name, icon');
    expect(line).not.toContain('Secret name');
    expect(line).not.toContain('lock');
  });
});
