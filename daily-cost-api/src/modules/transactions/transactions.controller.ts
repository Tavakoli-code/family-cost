import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Permission } from '../../common/constants/permissions';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { FamilyScoped } from '../../common/decorators/family-scoped.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthUser } from '../../common/types/auth-request';
import { ApiCreateTransaction } from './docs/transactions.docs';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { TransactionsService } from './transactions.service';

@ApiTags('Transactions')
@ApiBearerAuth()
@FamilyScoped()
@Controller('families/:familyId/transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Post()
  @RequirePermissions(Permission.TRANSACTION_CREATE)
  @ApiCreateTransaction()
  create(
    @Param('familyId', ParseUUIDPipe) familyId: string,
    @Body() dto: CreateTransactionDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transactions.create(familyId, user.id, dto);
  }
}
