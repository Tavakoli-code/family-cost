import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WalletType } from '@prisma/client';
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

export class CreateWalletDto {
  @ApiProperty({
    example: 'Home cash',
    maxLength: WALLET_NAME_MAX_LENGTH,
    description:
      '1 to 60 characters. Extra spaces are trimmed and collapsed. Must be unique in the family, ignoring case.',
  })
  @Transform(normalizeName)
  @IsString()
  @MinLength(1)
  @MaxLength(WALLET_NAME_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]+$/u, {
    message: 'name must not contain control characters',
  })
  name: string;

  @ApiPropertyOptional({
    enum: WalletType,
    enumName: 'WalletType',
    default: WalletType.CASH,
    description:
      'Where the money is. `SAVINGS` wallets are counted as savings in reports.',
  })
  @OptionalNotNull()
  @IsEnum(WalletType)
  type?: WalletType;

  @ApiPropertyOptional({
    type: Number,
    minimum: 0,
    maximum: MAX_OPENING_BALANCE_MINOR,
    default: 0,
    example: 500000,
    description:
      'The money already in the wallet when you start tracking, as a whole number in minor units. ' +
      'The balance is this amount plus everything recorded afterwards.',
  })
  @OptionalNotNull()
  @IsInt()
  @Min(0)
  @Max(MAX_OPENING_BALANCE_MINOR)
  openingBalanceMinor?: number;
}
