import { Injectable } from '@nestjs/common';
import { Prisma, TransactionType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { emptyTotals, type LedgerTotals } from './wallet-balance';

@Injectable()
export class WalletBalancesService {
  constructor(private readonly prisma: PrismaService) {}

  async getTotals(
    familyId: string,
    walletId?: string,
  ): Promise<Map<string, LedgerTotals>> {
    const live: Prisma.TransactionWhereInput = { familyId, deletedAt: null };

    const [bySource, byTarget] = await this.prisma.$transaction(
      [
        this.prisma.transaction.groupBy({
          by: ['walletId', 'type'],
          where: walletId ? { ...live, walletId } : live,
          _sum: { amountMinor: true },
        }),
        this.prisma.transaction.groupBy({
          by: ['toWalletId'],
          where: {
            ...live,
            type: TransactionType.TRANSFER,
            toWalletId: walletId ?? { not: null },
          },
          _sum: { amountMinor: true },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    const totals = new Map<string, LedgerTotals>();
    const entry = (id: string): LedgerTotals => {
      let current = totals.get(id);
      if (!current) {
        current = emptyTotals();
        totals.set(id, current);
      }
      return current;
    };

    for (const row of bySource) {
      const sum = Number(row._sum.amountMinor ?? 0);
      const wallet = entry(row.walletId);
      switch (row.type) {
        case TransactionType.INCOME:
          wallet.incomeMinor += sum;
          break;
        case TransactionType.EXPENSE:
          wallet.expenseMinor += sum;
          break;
        case TransactionType.TRANSFER:
          wallet.transfersOutMinor += sum;
          break;
      }
    }

    for (const row of byTarget) {
      if (row.toWalletId) {
        entry(row.toWalletId).transfersInMinor += Number(
          row._sum.amountMinor ?? 0,
        );
      }
    }

    return totals;
  }
}
