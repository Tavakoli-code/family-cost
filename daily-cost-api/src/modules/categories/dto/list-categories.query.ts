import { ApiPropertyOptional } from '@nestjs/swagger';
import { CategoryType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum } from 'class-validator';
import { OptionalNotNull } from '../../../common/validation/optional-not-null.decorator';
import { toBoolean } from '../../../common/validation/transforms';

export class ListCategoriesQueryDto {
  @ApiPropertyOptional({
    enum: CategoryType,
    enumName: 'CategoryType',
    description: 'Only categories of this type. Leave it out for both.',
  })
  @OptionalNotNull()
  @IsEnum(CategoryType)
  type?: CategoryType;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'Also return archived (`INACTIVE`) categories. `true` or `false`.',
  })
  @OptionalNotNull()
  @Transform(toBoolean)
  @IsBoolean()
  includeArchived?: boolean;
}
