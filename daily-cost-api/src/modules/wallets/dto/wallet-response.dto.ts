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
      'The starting amount, in minor units. The current balance is not part of this response yet.',
  })
  openingBalanceMinor: number;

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
