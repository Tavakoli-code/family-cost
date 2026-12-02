import { ApiProperty } from '@nestjs/swagger';
import { RecordStatus, WalletType } from '@prisma/client';

export class WalletCreatorDto {
  @ApiProperty({
    format: 'uuid',
    description: 'User id of the member who created the wallet',
  })
  id: string;

  @ApiProperty({ example: 'Ali Ahmadi' })
  fullName: string;
}

export class WalletResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Home cash' })
  name: string;

  @ApiProperty({
    enum: WalletType,
    enumName: 'WalletType',
    example: WalletType.CASH,
  })
  type: WalletType;

  @ApiProperty({
    example: 500000,
    description:
      'The amount the wallet started with, in minor units. It can be corrected with `PATCH`.',
  })
  openingBalanceMinor: number;

  @ApiProperty({
    example: 450000,
    description:
      'The current balance in minor units: `openingBalanceMinor + income - expense + transfers in - transfers out`. ' +
      'Always calculated from the ledger, never stored; deleted transactions are ignored. ' +
      'It can be negative, and it can exceed 2000000000 even though a single amount cannot: use a 64-bit integer.',
  })
  balanceMinor: number;

  @ApiProperty({
    enum: RecordStatus,
    enumName: 'RecordStatus',
    example: RecordStatus.ACTIVE,
    description:
      '`INACTIVE` means archived. Archived wallets keep their balance.',
  })
  status: RecordStatus;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-02T10:15:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-12-02T10:15:00.000Z',
  })
  updatedAt: Date;

  @ApiProperty({ type: WalletCreatorDto })
  createdBy: WalletCreatorDto;
}
