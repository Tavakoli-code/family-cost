import { ApiProperty } from '@nestjs/swagger';
import { FamilyRole } from '@prisma/client';

export class MemberUserDto {
  @ApiProperty({ format: 'uuid', description: 'User id' })
  id: string;

  @ApiProperty({ example: 'Ali Ahmadi' })
  fullName: string;
}

export class MemberResponseDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Membership id. Use this, not the user id, in `/members/{memberId}` routes.',
  })
  id: string;

  @ApiProperty({
    enum: FamilyRole,
    enumName: 'FamilyRole',
    example: FamilyRole.MEMBER,
  })
  role: FamilyRole;

  @ApiProperty({
    type: String,
    format: 'date-time',
    example: '2026-11-30T10:15:00.000Z',
  })
  joinedAt: Date;

  @ApiProperty({ type: MemberUserDto })
  user: MemberUserDto;

  @ApiProperty({
    description: 'true for the signed-in user, so the app can mark "You"',
  })
  isMe: boolean;
}
