import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/types/auth-request';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { ApiAcceptInvitation } from './docs/invitations.docs';
import { InvitationAcceptanceService } from './invitation-acceptance.service';
import { ThrottlerGuard } from '@nestjs/throttler';

@ApiTags('Invitations')
@ApiBearerAuth()
@Controller('invitations')
export class AcceptInvitationController {
  constructor(private readonly acceptance: InvitationAcceptanceService) {}

  @Post('accept')
  @UseGuards(ThrottlerGuard)
  @ApiAcceptInvitation()
  accept(@CurrentUser() user: AuthUser, @Body() dto: AcceptInvitationDto) {
    return this.acceptance.accept(user.id, dto.code);
  }
}