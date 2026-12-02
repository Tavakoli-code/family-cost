import { Module } from '@nestjs/common';
import { WalletBalancesService } from './wallet-balances.service';
import { WalletsController } from './wallets.controller';
import { WalletsService } from './wallets.service';

@Module({
  controllers: [WalletsController],
  providers: [WalletsService, WalletBalancesService],
  exports: [WalletsService, WalletBalancesService],
})
export class WalletsModule {}
