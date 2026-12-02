import { Injectable, Logger } from '@nestjs/common';
import { Prisma, RecordStatus, WalletType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateWalletDto } from './dto/create-wallet.dto';
import type { UpdateWalletDto } from './dto/update-wallet.dto';
import type { WalletResponseDto } from './dto/wallet-response.dto';
import { balanceOf } from './wallet-balance';
import { WalletBalancesService } from './wallet-balances.service';
import {
  walletHasTransactions,
  walletNameTaken,
  walletNotFound,
} from './wallets.errors';

const WALLET_SELECT = {
  id: true,
  name: true,
  type: true,
  openingBalanceMinor: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  creator: { select: { id: true, fullName: true } },
} satisfies Prisma.WalletSelect;

type WalletRow = Prisma.WalletGetPayload<{ select: typeof WALLET_SELECT }>;

@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly balances: WalletBalancesService,
  ) {}

  async list(
    familyId: string,
    includeArchived = false,
  ): Promise<WalletResponseDto[]> {
    const where: Prisma.WalletWhereInput = { familyId, deletedAt: null };
    if (!includeArchived) where.status = RecordStatus.ACTIVE;

    const [rows, totals] = await Promise.all([
      this.prisma.wallet.findMany({
        where,
        select: WALLET_SELECT,
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      }),
      this.balances.getTotals(familyId),
    ]);
    return rows.map((row) => this.toResponse(row, balanceOf(row, totals)));
  }

  async get(familyId: string, walletId: string): Promise<WalletResponseDto> {
    return this.withBalance(familyId, await this.getRow(familyId, walletId));
  }

  async create(
    familyId: string,
    userId: string,
    dto: CreateWalletDto,
  ): Promise<WalletResponseDto> {
    await this.assertNameAvailable(familyId, dto.name);

    const row = await this.prisma.wallet.create({
      data: {
        familyId,
        name: dto.name,
        type: dto.type ?? WalletType.CASH,
        openingBalanceMinor: dto.openingBalanceMinor ?? 0,
        createdBy: userId,
      },
      select: WALLET_SELECT,
    });

    this.logger.log(
      `Wallet ${row.id} (${row.type}) created in family ${familyId} by user ${userId}`,
    );
    return this.toResponse(row, row.openingBalanceMinor);
  }

  async update(
    familyId: string,
    walletId: string,
    userId: string,
    dto: UpdateWalletDto,
  ): Promise<WalletResponseDto> {
    const current = await this.getRow(familyId, walletId);
    const data: Prisma.WalletUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.openingBalanceMinor !== undefined)
      data.openingBalanceMinor = dto.openingBalanceMinor;

    const changed = Object.keys(data);
    if (changed.length === 0) return this.withBalance(familyId, current);

    if (dto.name !== undefined)
      await this.assertNameAvailable(familyId, dto.name, walletId);

    let row: WalletRow;
    try {
      row = await this.prisma.wallet.update({
        where: { id: walletId, familyId, deletedAt: null },
        data,
        select: WALLET_SELECT,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw walletNotFound();
      }
      throw error;
    }

    this.logger.log(
      `Wallet ${walletId} of family ${familyId} updated by user ${userId} (fields: ${changed.join(', ')})`,
    );
    return this.withBalance(familyId, row);
  }

  /**
   * Soft delete, allowed only for a wallet no transaction uses. The row is locked
   * while the check runs, so a transaction cannot be added between check and delete.
   */
  async remove(
    familyId: string,
    walletId: string,
    userId: string,
  ): Promise<{ success: true }> {
    await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM wallets
        WHERE id = ${walletId}::uuid AND family_id = ${familyId}::uuid AND deleted_at IS NULL
        FOR UPDATE`;
      if (locked.length === 0) throw walletNotFound();

      const transactionCount = await tx.transaction.count({
        where: {
          deletedAt: null,
          OR: [{ walletId }, { toWalletId: walletId }],
        },
      });
      if (transactionCount > 0) throw walletHasTransactions(transactionCount);

      await tx.wallet.update({
        where: { id: walletId },
        data: { deletedAt: new Date() },
      });
    });

    this.logger.log(
      `Wallet ${walletId} of family ${familyId} deleted by user ${userId}`,
    );
    return { success: true };
  }

  private async getRow(familyId: string, walletId: string): Promise<WalletRow> {
    const row = await this.prisma.wallet.findFirst({
      where: { id: walletId, familyId, deletedAt: null },
      select: WALLET_SELECT,
    });
    if (!row) throw walletNotFound();
    return row;
  }

  /** Names are unique per family, ignoring case, among wallets that are not deleted. */
  private async assertNameAvailable(
    familyId: string,
    name: string,
    exceptId?: string,
  ) {
    const where: Prisma.WalletWhereInput = {
      familyId,
      deletedAt: null,
      name: { equals: name, mode: 'insensitive' },
    };
    if (exceptId) where.id = { not: exceptId };

    const taken = await this.prisma.wallet.findFirst({
      where,
      select: { id: true },
    });
    if (taken) throw walletNameTaken();
  }

  private async withBalance(
    familyId: string,
    row: WalletRow,
  ): Promise<WalletResponseDto> {
    const totals = await this.balances.getTotals(familyId, row.id);
    return this.toResponse(row, balanceOf(row, totals));
  }

  private toResponse(row: WalletRow, balanceMinor: number): WalletResponseDto {
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      openingBalanceMinor: row.openingBalanceMinor,
      balanceMinor,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.creator,
    };
  }
}
