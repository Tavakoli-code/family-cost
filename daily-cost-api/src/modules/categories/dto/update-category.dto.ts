import { ApiPropertyOptional } from '@nestjs/swagger';
import { RecordStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsOptional,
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

/**
 * Only the fields you send change. `type`, `nameKey` and `sortOrder` cannot be
 * changed: they are rejected as unknown fields.
 */
export class UpdateCategoryDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'Groceries',
    maxLength: CATEGORY_NAME_MAX_LENGTH,
    description:
      'A new name; same rules as on creation. On a default category this overrides the translated name (its `nameKey` stays). ' +
      '`null` removes that override, so the default category shows its translated name again. `null` is refused for custom categories.',
  })
  @IsOptional()
  @Transform(normalizeName)
  @IsString()
  @MinLength(1)
  @MaxLength(CATEGORY_NAME_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'sports_esports',
    maxLength: CATEGORY_ICON_MAX_LENGTH,
    description: 'A Material icon name. `null` removes the icon.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(CATEGORY_ICON_MAX_LENGTH)
  @Matches(CATEGORY_ICON_PATTERN, {
    message: 'icon must contain only lowercase letters, digits and underscores',
  })
  icon?: string | null;

  @ApiPropertyOptional({
    enum: RecordStatus,
    enumName: 'RecordStatus',
    description:
      '`INACTIVE` archives the category: it leaves the default list and cannot be chosen for new transactions, ' +
      'but existing transactions and reports keep it. `ACTIVE` restores it (its name must still be free).',
  })
  @OptionalNotNull()
  @IsEnum(RecordStatus)
  status?: RecordStatus;
}
