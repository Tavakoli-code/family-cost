import { ApiPropertyOptional } from '@nestjs/swagger';
import { FamilyRole } from '@prisma/client';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ASSIGNABLE_ROLES,
  type AssignableRole,
} from '../../members/dto/change-member-role.dto';
import {
  INVITATION_DEFAULT_EXPIRY_HOURS,
  INVITATION_MAX_EXPIRY_HOURS,
  INVITATION_MIN_EXPIRY_HOURS,
} from '../invitations.constants';

export class CreateInvitationDto {
  @ApiPropertyOptional({
    enum: ASSIGNABLE_ROLES,
    enumName: 'AssignableRole',
    default: FamilyRole.MEMBER,
    example: FamilyRole.MEMBER,
    description:
      'The role the person gets when they join. `OWNER` cannot be invited. ' +
      'Only the family owner may create an `ADMIN` invitation.',
  })
  @IsOptional()
  @IsIn(ASSIGNABLE_ROLES)
  role?: AssignableRole;

  @ApiPropertyOptional({
    type: Number,
    minimum: INVITATION_MIN_EXPIRY_HOURS,
    maximum: INVITATION_MAX_EXPIRY_HOURS,
    default: INVITATION_DEFAULT_EXPIRY_HOURS,
    example: INVITATION_DEFAULT_EXPIRY_HOURS,
    description: 'How long the code works, in whole hours (1 to 336, that is 14 days)',
  })
  @IsOptional()
  @IsInt()
  @Min(INVITATION_MIN_EXPIRY_HOURS)
  @Max(INVITATION_MAX_EXPIRY_HOURS)
  expiresInHours?: number;
}