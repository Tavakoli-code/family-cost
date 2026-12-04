import { ApiProperty } from '@nestjs/swagger';
import { CategoryType, RecordStatus } from '@prisma/client';

export class CategoryResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: CategoryType,
    enumName: 'CategoryType',
    example: CategoryType.EXPENSE,
  })
  type: CategoryType;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Gym',
    description:
      'The name given by a family member. Always set on custom categories; on default categories it is `null` until someone renames them.',
  })
  name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'category.expense.food',
    description:
      'Translation key of a default category, never changed. `null` on custom categories. ' +
      'To show a category: use `name` when it is not `null`, otherwise translate `nameKey` (Dari, Pashto or English).',
  })
  nameKey: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'fitness_center',
    description: 'A Material icon name, or `null`',
  })
  icon: string | null;

  @ApiProperty({
    example: false,
    description:
      '`true` for the categories every family gets when it is created (they have a `nameKey`)',
  })
  isDefault: boolean;

  @ApiProperty({
    example: 13,
    description: 'Position within the type: smaller comes first',
  })
  sortOrder: number;

  @ApiProperty({
    enum: RecordStatus,
    enumName: 'RecordStatus',
    example: RecordStatus.ACTIVE,
    description: '`INACTIVE` means archived',
  })
  status: RecordStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-03T10:15:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-03T10:15:00.000Z',
  })
  updatedAt: Date;
}
