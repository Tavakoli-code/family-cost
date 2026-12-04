import { ApiProperty } from '@nestjs/swagger';
import { TransactionType } from '@prisma/client';

export class TransactionWalletDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Home cash' })
  name: string;
}

export class TransactionCategoryDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    type: String,
    nullable: true,
    example: null,
    description:
      'The name given by a family member, or `null` on a default category',
  })
  name: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'category.expense.food',
    description:
      'Translation key of a default category. Show `name` when it is not `null`, otherwise translate `nameKey`.',
  })
  nameKey: string | null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'restaurant',
    description: 'A Material icon name, or `null`',
  })
  icon: string | null;
}

export class TransactionCreatorDto {
  @ApiProperty({
    format: 'uuid',
    description: 'User id of the member who recorded the transaction',
  })
  id: string;

  @ApiProperty({ example: 'Ali Ahmadi' })
  fullName: string;
}

export class TransactionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({
    enum: TransactionType,
    enumName: 'TransactionType',
    example: TransactionType.EXPENSE,
  })
  type: TransactionType;

  @ApiProperty({
    example: 45000,
    description: 'Always positive, in minor units. The sign comes from `type`.',
  })
  amountMinor: number;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Vegetables and bread',
  })
  note: string | null;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-04T05:00:00.000Z',
    description: 'When it happened, in UTC',
  })
  occurredAt: Date;

  @ApiProperty({
    type: TransactionWalletDto,
    description:
      'The wallet money was received in, spent from, or (transfer) taken from',
  })
  wallet: TransactionWalletDto;

  @ApiProperty({
    type: TransactionWalletDto,
    nullable: true,
    description:
      'Transfers only: the wallet that received the money. `null` otherwise.',
  })
  toWallet: TransactionWalletDto | null;

  @ApiProperty({
    type: TransactionCategoryDto,
    nullable: true,
    description: '`null` for transfers',
  })
  category: TransactionCategoryDto | null;

  @ApiProperty({ type: TransactionCreatorDto })
  createdBy: TransactionCreatorDto;

  @ApiProperty({
    example: 1,
    description:
      'Starts at 1 and grows with every change. Edits will have to send the version they last saw.',
  })
  version: number;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-04T09:31:12.000Z',
    description: 'When it was entered',
  })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-04T09:31:12.000Z',
  })
  updatedAt: Date;
}
