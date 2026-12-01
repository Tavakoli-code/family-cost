import { ApiProperty } from '@nestjs/swagger';
import { FamilyRole } from '@prisma/client';
import { IsIn } from 'class-validator';

export const ASSIGNABLE_ROLES = [
  FamilyRole.ADMIN,
  FamilyRole.MEMBER,
  FamilyRole.VIEWER,
] as const;

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

export class ChangeMemberRoleDto {
  @ApiProperty({
    enum: ASSIGNABLE_ROLES,
    enumName: 'AssignableRole',
    example: FamilyRole.ADMIN,
    description:
      'The new role. `OWNER` cannot be assigned. ' +
      '`ADMIN`: manages wallets, categories and members. `MEMBER`: adds transactions and edits their own. `VIEWER`: read only.',
  })
  @IsIn(ASSIGNABLE_ROLES)
  role: AssignableRole;
}
