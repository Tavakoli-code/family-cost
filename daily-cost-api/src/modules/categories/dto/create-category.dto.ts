import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CategoryType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { OptionalNotNull } from '../../../common/validation/optional-not-null.decorator';
import { normalizeName } from '../../../common/validation/transforms';
import {
  CATEGORY_ICON_MAX_LENGTH,
  CATEGORY_ICON_PATTERN,
  CATEGORY_NAME_MAX_LENGTH,
} from '../categories.constants';

export class CreateCategoryDto {
  @ApiProperty({
    enum: CategoryType,
    enumName: 'CategoryType',
    example: CategoryType.EXPENSE,
    description:
      'Whether the category is for money spent or money received. It cannot be changed later.',
  })
  @IsEnum(CategoryType)
  type: CategoryType;

  @ApiProperty({
    example: 'Gym',
    maxLength: CATEGORY_NAME_MAX_LENGTH,
    description:
      '1 to 60 characters. Extra spaces are trimmed and collapsed. Must be unique among the active categories of the same type, ignoring case.',
  })
  @Transform(normalizeName)
  @IsString()
  @MinLength(1)
  @MaxLength(CATEGORY_NAME_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name: string;

  @ApiPropertyOptional({
    example: 'fitness_center',
    maxLength: CATEGORY_ICON_MAX_LENGTH,
    description:
      'A Material icon name: lowercase letters, digits and underscores. The app falls back to a generic icon for names it does not know.',
  })
  @OptionalNotNull()
  @IsString()
  @MaxLength(CATEGORY_ICON_MAX_LENGTH)
  @Matches(CATEGORY_ICON_PATTERN, {
    message: 'icon must contain only lowercase letters, digits and underscores',
  })
  icon?: string;
}
