import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '../../common/constants/permissions';
import { CurrentFamilyMembership } from '../../common/decorators/current-family-membership.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyScoped } from '../../common/decorators/family-scoped.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthUser } from '../../common/types/auth-request';
import type { FamilyMembershipContext } from '../../common/types/family-membership-context.type';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import {
  ApiCreateInvitation,
  ApiListInvitations,
  ApiRevokeInvitation,
} from './docs/invitations.docs';
import { InvitationsService, type InvitationActor } from './invitations.service';

@ApiTags('Invitations')
@ApiBearerAuth()
@FamilyScoped()
@Controller('families/:familyId/invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post()
  @RequirePermissions(Permission.FAMILY_MANAGE_MEMBERS)
  @ApiCreateInvitation()
  create(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Body() dto: CreateInvitationDto,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.invitations.create(familyId, this.actor(user, membership), dto);
  }

  @Get()
  @RequirePermissions(Permission.FAMILY_MANAGE_MEMBERS)
  @ApiListInvitations()
  list(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.invitations.list(familyId, this.actor(user, membership));
  }

  @Delete(':invitationId')
  @RequirePermissions(Permission.FAMILY_MANAGE_MEMBERS)
  @ApiRevokeInvitation()
  revoke(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('invitationId', ParseUUIDPipe) invitationId: string,
    @CurrentUser() user: AuthUser,
    @CurrentFamilyMembership() membership: FamilyMembershipContext,
  ) {
    return this.invitations.revoke(familyId, invitationId, this.actor(user, membership));
  }

  private actor(user: AuthUser, membership: FamilyMembershipContext): InvitationActor {
    return { userId: user.id, role: membership.role };
  }
}