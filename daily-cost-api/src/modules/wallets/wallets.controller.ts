import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '../../common/constants/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyScoped } from '../../common/decorators/family-scoped.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthUser } from '../../common/types/auth-request';
import { CreateWalletDto } from './dto/create-wallet.dto';
import { ListWalletsQueryDto } from './dto/list-wallets.query';
import { UpdateWalletDto } from './dto/update-wallet.dto';
import {
  ApiCreateWallet,
  ApiDeleteWallet,
  ApiGetWallet,
  ApiListWallets,
  ApiUpdateWallet,
} from './docs/wallets.docs';
import { WalletsService } from './wallets.service';

@ApiTags('Wallets')
@ApiBearerAuth()
@FamilyScoped()
@Controller('families/:familyId/wallets')
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Get()
  @RequirePermissions(Permission.WALLET_VIEW)
  @ApiListWallets()
  list(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Query() query: ListWalletsQueryDto,
  ) {
    return this.wallets.list(familyId, query.includeArchived ?? false);
  }

  @Get(':walletId')
  @RequirePermissions(Permission.WALLET_VIEW)
  @ApiGetWallet()
  get(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('walletId', ParseUUIDPipe) walletId: string,
  ) {
    return this.wallets.get(familyId, walletId);
  }

  @Post()
  @RequirePermissions(Permission.WALLET_MANAGE)
  @ApiCreateWallet()
  create(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Body() dto: CreateWalletDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.wallets.create(familyId, user.id, dto);
  }

  @Patch(':walletId')
  @RequirePermissions(Permission.WALLET_MANAGE)
  @ApiUpdateWallet()
  update(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('walletId', ParseUUIDPipe) walletId: string,
    @Body() dto: UpdateWalletDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.wallets.update(familyId, walletId, user.id, dto);
  }

  @Delete(':walletId')
  @RequirePermissions(Permission.WALLET_MANAGE)
  @ApiDeleteWallet()
  remove(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Param('walletId', ParseUUIDPipe) walletId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.wallets.remove(familyId, walletId, user.id);
  }
}
