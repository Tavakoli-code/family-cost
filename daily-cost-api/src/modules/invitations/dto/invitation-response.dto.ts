import { ApiProperty } from '@nestjs/swagger';
import { FamilyRole } from '@prisma/client';

export class InvitationCreatorDto {
  @ApiProperty({ format: 'uuid', description: 'User id of the person who created the invitation' })
  id: string;

  @ApiProperty({ example: 'Ali Ahmadi' })
  fullName: string;
}

export class InvitationResponseDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Invitation id. Use it to revoke: `DELETE /families/{familyId}/invitations/{invitationId}`.',
  })
  id: string;

  @ApiProperty({
    example: 'K7M2QX9P',
    description:
      'The 8 character code to share. Letters are uppercase; `0`, `O`, `1`, `I` and `L` never appear. ' +
      'The app may show it grouped (`K7M2-QX9P`); the API accepts it with or without the dash.',
  })
  code: string;

  @ApiProperty({ enum: FamilyRole, enumName: 'FamilyRole', example: FamilyRole.MEMBER })
  role: FamilyRole;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-05T10:15:00.000Z' })
  expiresAt: Date;

  @ApiProperty({ type: String, format: 'date-time', example: '2026-12-02T10:15:00.000Z' })
  createdAt: Date;

  @ApiProperty({ type: InvitationCreatorDto })
  createdBy: InvitationCreatorDto;
}