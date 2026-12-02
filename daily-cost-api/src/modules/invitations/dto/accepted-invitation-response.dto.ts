import { ApiProperty } from '@nestjs/swagger';
import { FamilyRole } from '@prisma/client';

export class AcceptedFamilyDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Ahmadi family' })
  name: string;
}

export class AcceptedInvitationResponseDto {
  @ApiProperty({ type: AcceptedFamilyDto })
  family: AcceptedFamilyDto;

  @ApiProperty({ format: 'uuid', description: 'The new membership id' })
  memberId: string;

  @ApiProperty({ enum: FamilyRole, enumName: 'FamilyRole', example: FamilyRole.MEMBER })
  role: FamilyRole;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-02T10:15:00.000Z' })
  joinedAt: Date;
}