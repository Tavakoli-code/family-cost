import { Injectable, Logger } from '@nestjs/common';
import { CategoryType, Prisma, RecordStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MAX_CATEGORIES_PER_TYPE } from './categories.constants';
import {
  categoryLimitReached,
  categoryNameRequired,
  categoryNameTaken,
  categoryNotFound,
} from './categories.errors';
import type { CategoryResponseDto } from './dto/category-response.dto';
import type { CreateCategoryDto } from './dto/create-category.dto';
import type { UpdateCategoryDto } from './dto/update-category.dto';

export interface CategoryFilters {
  type?: CategoryType;
  includeArchived?: boolean;
}

const CATEGORY_SELECT = {
  id: true,
  type: true,
  name: true,
  nameKey: true,
  icon: true,
  sortOrder: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{
  select: typeof CATEGORY_SELECT;
}>;

@Injectable()
export class CategoriesService {
  private readonly logger = new Logger(CategoriesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(
    familyId: string,
    filters: CategoryFilters = {},
  ): Promise<CategoryResponseDto[]> {
    const where: Prisma.CategoryWhereInput = { familyId };
    if (filters.type) where.type = filters.type;
    if (!filters.includeArchived) where.status = RecordStatus.ACTIVE;

    const rows = await this.prisma.category.findMany({
      where,
      select: CATEGORY_SELECT,
      orderBy: [
        { status: 'asc' },
        { type: 'asc' },
        { sortOrder: 'asc' },
        { createdAt: 'asc' },
      ],
    });
    return rows.map((row) => this.toResponse(row));
  }

  async get(
    familyId: string,
    categoryId: string,
  ): Promise<CategoryResponseDto> {
    return this.toResponse(await this.getRow(familyId, categoryId));
  }

  async create(
    familyId: string,
    userId: string,
    dto: CreateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const [existing, last] = await Promise.all([
      this.prisma.category.count({ where: { familyId, type: dto.type } }),
      this.prisma.category.aggregate({
        where: { familyId, type: dto.type },
        _max: { sortOrder: true },
      }),
    ]);
    if (existing >= MAX_CATEGORIES_PER_TYPE) throw categoryLimitReached();

    await this.assertNameAvailable(familyId, dto.type, dto.name);

    const row = await this.prisma.category.create({
      data: {
        familyId,
        type: dto.type,
        name: dto.name,
        icon: dto.icon ?? null,
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
      select: CATEGORY_SELECT,
    });

    this.logger.log(
      `Category ${row.id} (${row.type}) created in family ${familyId} by user ${userId}`,
    );
    return this.toResponse(row);
  }

  async update(
    familyId: string,
    categoryId: string,
    userId: string,
    dto: UpdateCategoryDto,
  ): Promise<CategoryResponseDto> {
    const current = await this.getRow(familyId, categoryId);

    const data: Prisma.CategoryUpdateInput = {};
    let nextName = current.name;

    if (dto.name !== undefined) {
      if (dto.name === null && current.nameKey === null)
        throw categoryNameRequired();
      data.name = dto.name;
      nextName = dto.name;
    }
    if (dto.icon !== undefined) data.icon = dto.icon; // null removes the icon
    if (dto.status !== undefined) data.status = dto.status;

    const changed = Object.keys(data);
    if (changed.length === 0) return this.toResponse(current);

    const nextStatus = dto.status ?? current.status;
    const restoring =
      current.status === RecordStatus.INACTIVE &&
      nextStatus === RecordStatus.ACTIVE;
    const renaming = typeof dto.name === 'string';
    if (
      nextStatus === RecordStatus.ACTIVE &&
      nextName !== null &&
      (renaming || restoring)
    ) {
      await this.assertNameAvailable(
        familyId,
        current.type,
        nextName,
        categoryId,
      );
    }

    const row = await this.prisma.category.update({
      where: { id: categoryId, familyId },
      data,
      select: CATEGORY_SELECT,
    });

    this.logger.log(
      `Category ${categoryId} of family ${familyId} updated by user ${userId} (fields: ${changed.join(', ')})`,
    );
    return this.toResponse(row);
  }

  private async getRow(
    familyId: string,
    categoryId: string,
  ): Promise<CategoryRow> {
    const row = await this.prisma.category.findFirst({
      where: { id: categoryId, familyId },
      select: CATEGORY_SELECT,
    });
    if (!row) throw categoryNotFound();
    return row;
  }

  private async assertNameAvailable(
    familyId: string,
    type: CategoryType,
    name: string,
    exceptId?: string,
  ) {
    const where: Prisma.CategoryWhereInput = {
      familyId,
      type,
      status: RecordStatus.ACTIVE,
      name: { equals: name, mode: 'insensitive' },
    };
    if (exceptId) where.id = { not: exceptId };

    const taken = await this.prisma.category.findFirst({
      where,
      select: { id: true },
    });
    if (taken) throw categoryNameTaken();
  }

  private toResponse(row: CategoryRow): CategoryResponseDto {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      nameKey: row.nameKey,
      icon: row.icon,
      isDefault: row.nameKey !== null,
      sortOrder: row.sortOrder,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
