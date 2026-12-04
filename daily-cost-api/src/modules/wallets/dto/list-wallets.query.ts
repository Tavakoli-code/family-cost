import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';
import { OptionalNotNull } from '../../../common/validation/optional-not-null.decorator';
import { toBoolean } from '../../../common/validation/transforms';

export class ListWalletsQueryDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'Also return archived (`INACTIVE`) wallets. `true` or `false`.',
  })
  @OptionalNotNull()
  @Transform(toBoolean)
  @IsBoolean()
  includeArchived?: boolean;
}
