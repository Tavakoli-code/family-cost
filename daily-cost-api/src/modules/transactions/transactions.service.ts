import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validationFailed } from '../../common/exceptions/validation-failed';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateTransactionDto } from './dto/create-transaction.dto';
import type { TransactionResponseDto } from './dto/transaction-response.dto';
import {
  checkOccurredAt,
  checkReferences,
  validateShape,
  type TransactionInput,
  type WalletRef,
} from './transaction-rules';

const TRANSACTION_SELECT = {
  id: true,
  type: true,
  amountMinor: true,
  note: true,
  occurredAt: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  wallet: { select: { id: true, name: true } },
  toWallet: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, nameKey: true, icon: true } },
  creator: { select: { id: true, fullName: true } }, // never the email
} satisfies Prisma.TransactionSelect;

type TransactionRow = Prisma.TransactionGetPayload<{
  select: typeof TRANSACTION_SELECT;
}>;

@Injectable()
export class TransactionsService {
  private readonly logger = new Logger(TransactionsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(
    familyId: string,
    userId: string,
    dto: CreateTransactionDto,
  ): Promise<TransactionResponseDto> {
    const input: TransactionInput = {
      type: dto.type,
      walletId: dto.walletId,
      toWalletId: dto.toWalletId,
      categoryId: dto.categoryId,
    };
    const occurredAt = new Date(dto.occurredAt);

    const dateIssue = checkOccurredAt(occurredAt, new Date());
    const early = [...validateShape(input), ...(dateIssue ? [dateIssue] : [])];
    if (early.length > 0) throw validationFailed(early);

    const row = await this.prisma.$transaction(async (tx) => {
      const wallets = await this.lockWallets(tx, familyId, [
        input.walletId,
        ...(input.toWalletId ? [input.toWalletId] : []),
      ]);

      const category = input.categoryId
        ? await tx.category.findFirst({
            where: { id: input.categoryId, familyId },
            select: { id: true, type: true, status: true },
          })
        : null;

      const problems = checkReferences(input, wallets, category);
      if (problems.length > 0) throw validationFailed(problems);

      return tx.transaction.create({
        data: {
          familyId,
          type: dto.type,
          walletId: dto.walletId,
          toWalletId: dto.toWalletId ?? null,
          categoryId: dto.categoryId ?? null,
          amountMinor: dto.amountMinor,
          note: dto.note ?? null,
          occurredAt,
          createdBy: userId,
        },
        select: TRANSACTION_SELECT,
      });
    });

    this.logger.log(
      `Transaction ${row.id} (${row.type}) created in family ${familyId} by user ${userId}`,
    );
    return this.toResponse(row);
  }

  private async lockWallets(
    tx: Prisma.TransactionClient,
    familyId: string,
    walletIds: string[],
  ): Promise<Map<string, WalletRef>> {
    const found = new Map<string, WalletRef>();

    for (const id of [...new Set(walletIds)].sort()) {
      const rows = await tx.$queryRaw<WalletRef[]>`
        SELECT id::text AS id, status::text AS status
        FROM wallets
        WHERE id = ${id}::uuid AND family_id = ${familyId}::uuid AND deleted_at IS NULL
        FOR SHARE`;
      if (rows[0]) found.set(rows[0].id, rows[0]);
    }
    return found;
  }

  private toResponse(row: TransactionRow): TransactionResponseDto {
    return {
      id: row.id,
      type: row.type,
      amountMinor: row.amountMinor,
      note: row.note,
      occurredAt: row.occurredAt,
      wallet: row.wallet,
      toWallet: row.toWallet,
      category: row.category,
      createdBy: row.creator,
      version: row.version,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
