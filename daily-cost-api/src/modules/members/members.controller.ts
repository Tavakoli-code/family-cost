import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '../../common/constants/permissions';
import { CurrentFamilyMembership } from '../../common/decorators/current-family-membership.decorator'; // ◆
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyScoped } from '../../common/decorators/family-scoped.decorator'; // ◆
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator'; // ◆
import type { AuthUser } from '../../common/types/auth-request';
import type { FamilyMembershipContext } from '../../common/types/family-membership-context.type'; // ◆
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';
import {
  ApiChangeMemberRole,
  ApiLeaveFamily,
  ApiListMembers,
  ApiRemoveMember,
} from './docs/members.docs';
import { MembersService, type MemberActor } from './members.service';

@ApiTags('Members')
@ApiBearerAuth()
@FamilyScoped()
@Controller('families/:familyId/members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @RequirePermissions(Permission.FAMILY_VIEW)
  @ApiListMembers()
  list(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.members.list(familyId, user.id);
  }

  @Post('leave')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.FAMILY_VIEW)
  @ApiLeaveFamily()
  leave(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.members.leave(familyId, this.actor(user, membership));
  }

  @Patch(':memberId/role')
  @RequirePermissions(Permission.FAMILY_MANAGE_ROLES)
  @ApiChangeMemberRole()
  changeRole(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() dto: ChangeMemberRoleDto,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.members.changeRole(
      familyId,
      memberId,
      dto.role,
      this.actor(user, membership),
    );
  }

  @Delete(':memberId')
  @RequirePermissions(Permission.FAMILY_MANAGE_MEMBERS)
  @ApiRemoveMember()
  remove(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.members.remove(
      familyId,
      memberId,
      this.actor(user, membership),
    );
  }

  private actor(
    user: AuthUser,
    membership: FamilyMembershipContext,
  ): MemberActor {
    return {
      userId: user.id,
      memberId: membership.id,
      role: membership.role,
    };
  }
}
