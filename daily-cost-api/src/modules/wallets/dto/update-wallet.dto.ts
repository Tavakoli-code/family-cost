import { ApiPropertyOptional } from '@nestjs/swagger';
import { RecordStatus, WalletType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { OptionalNotNull } from '../../../common/validation/optional-not-null.decorator';
import {
  MAX_OPENING_BALANCE_MINOR,
  WALLET_NAME_MAX_LENGTH,
} from '../wallets.constants';
import { normalizeName } from '../../../common/validation/transforms';

export class UpdateWalletDto {
  @ApiPropertyOptional({
    example: 'Household cash',
    maxLength: WALLET_NAME_MAX_LENGTH,
    description:
      'New name. Same rules as on creation; renaming a wallet to its own name is fine.',
  })
  @OptionalNotNull()
  @Transform(normalizeName)
  @IsString()
  @MinLength(1)
  @MaxLength(WALLET_NAME_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name?: string;

  @ApiPropertyOptional({ enum: WalletType, enumName: 'WalletType' })
  @OptionalNotNull()
  @IsEnum(WalletType)
  type?: WalletType;

  @ApiPropertyOptional({
    enum: RecordStatus,
    enumName: 'RecordStatus',
    description:
      '`INACTIVE` archives the wallet: it disappears from the default list and cannot receive new transactions, ' +
      'but its history stays. `ACTIVE` restores it.',
  })
  @OptionalNotNull()
  @IsEnum(RecordStatus)
  status?: RecordStatus;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: MAX_OPENING_BALANCE_MINOR,
    description:
      'Corrects the starting amount, in minor units. The wallet balance changes by the same difference.',
  })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(MAX_OPENING_BALANCE_MINOR)
  openingBalanceMinor?: number;
}
