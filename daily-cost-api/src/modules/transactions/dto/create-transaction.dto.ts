import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TransactionType } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { OptionalNotNull } from '../../../common/validation/optional-not-null.decorator';
import {
  lowercase,
  normalizeNote,
} from '../../../common/validation/transforms';
import {
  MAX_TRANSACTION_AMOUNT_MINOR,
  TRANSACTION_NOTE_MAX_LENGTH,
} from '../transactions.constants';

const ISO_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

const NOTE_PATTERN = /^(?:[^\p{Cc}]|[\n\t])*$/u;

export class CreateTransactionDto {
  @ApiProperty({
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.EXPENSE,
    description:
      '`INCOME`: money received. `EXPENSE`: money spent. `TRANSFER`: money moved between two wallets of the family.',
  })
  @IsEnum(TransactionType)
  type: TransactionType;

  @ApiProperty({
    format: 'uuid',
    description:
      'The wallet the money is received in, spent from, or (for a transfer) taken from. Must be an active wallet of this family.',
  })
  @Transform(lowercase)
  @IsUUID()
  walletId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      '**Transfers only, and required for them:** the wallet that receives the money. Must be an active wallet of this family, different from `walletId`.',
  })
  @OptionalNotNull()
  @Transform(lowercase)
  @IsUUID()
  toWalletId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      '**Required for `INCOME` and `EXPENSE`, not allowed for `TRANSFER`.** An active category of this family whose type matches: an income needs an `INCOME` category, an expense an `EXPENSE` category.',
  })
  @OptionalNotNull()
  @Transform(lowercase)
  @IsUUID()
  categoryId?: string;

  @ApiProperty({
    type: Number,
    minimum: 1,
    maximum: MAX_TRANSACTION_AMOUNT_MINOR,
    example: 45000,
    description:
      'A positive whole number in minor units. The sign comes from `type`: send `45000` for an expense of 45000, never a negative number.',
  })
  @IsInt()
  @Min(1)
  @Max(MAX_TRANSACTION_AMOUNT_MINOR)
  amountMinor: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-04T09:30:00+04:30',
    description:
      'When it happened, ISO 8601 **with seconds and a time zone** (`Z` or an offset such as `+04:30`); a date without a time zone is rejected. ' +
      'It may differ from when it is entered. Allowed: from 2000-01-01 to 24 hours from now. Stored as UTC.',
  })
  @IsString()
  @Matches(ISO_WITH_OFFSET, {
    message:
      'occurredAt must be an ISO 8601 date-time with seconds and a time zone, for example 2026-12-04T09:30:00+04:30 or 2026-12-04T05:00:00Z',
  })
  @IsISO8601({ strict: true, strictSeparator: true })
  occurredAt: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: TRANSACTION_NOTE_MAX_LENGTH,
    example: 'Vegetables and bread',
    description:
      'Up to 500 characters; may have several lines. Edges are trimmed, and a blank note means no note.',
  })
  @OptionalNotNull()
  @Transform(normalizeNote)
  @IsString()
  @MaxLength(TRANSACTION_NOTE_MAX_LENGTH)
  @Matches(NOTE_PATTERN, {
    message: 'note must not contain control characters',
  })
  note?: string;
}
