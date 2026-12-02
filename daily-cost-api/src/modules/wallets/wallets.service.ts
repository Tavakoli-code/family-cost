import { Injectable, Logger } from '@nestjs/common';
import { Prisma, RecordStatus, WalletType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateWalletDto } from './dto/create-wallet.dto';
import type { UpdateWalletDto } from './dto/update-wallet.dto';
import type { WalletResponseDto } from './dto/wallet-response.dto';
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
  creator: { select: { id: true, fullName: true } }, // never the email
} satisfies Prisma.WalletSelect;

type WalletRow = Prisma.WalletGetPayload<{ select: typeof WALLET_SELECT }>;

@Injectable()
export class WalletsService {
  private readonly logger = new Logger(WalletsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(
    familyId: string,
    includeArchived = false,
  ): Promise<WalletResponseDto[]> {
    const where: Prisma.WalletWhereInput = { familyId, deletedAt: null };
    if (!includeArchived) where.status = RecordStatus.ACTIVE;

    const rows = await this.prisma.wallet.findMany({
      where,
      select: WALLET_SELECT,
      orderBy: [{ status: 'asc' }, { createdAt: 'asc' }], // active first, then oldest first
    });
    return rows.map((row) => this.toResponse(row));
  }

  async get(familyId: string, walletId: string): Promise<WalletResponseDto> {
    return this.toResponse(await this.getRow(familyId, walletId));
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
    return this.toResponse(row);
  }

  async update(
    familyId: string,
    walletId: string,
    userId: string,
    dto: UpdateWalletDto,
  ): Promise<WalletResponseDto> {
    const current = await this.getRow(familyId, walletId); // 404 first, before any other check

    const data: Prisma.WalletUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.openingBalanceMinor !== undefined)
      data.openingBalanceMinor = dto.openingBalanceMinor;

    const changed = Object.keys(data);
    if (changed.length === 0) return this.toResponse(current);

    if (dto.name !== undefined)
      await this.assertNameAvailable(familyId, dto.name, walletId);

    try {
      const row = await this.prisma.wallet.update({
        where: { id: walletId, familyId, deletedAt: null },
        data,
        select: WALLET_SELECT,
      });
      this.logger.log(
        `Wallet ${walletId} of family ${familyId} updated by user ${userId} (fields: ${changed.join(', ')})`,
      );
      return this.toResponse(row);
    } catch (error) {
      // Deleted by someone else between the read and the write.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        throw walletNotFound();
      }
      throw error;
    }
  }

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

  private toResponse(row: WalletRow): WalletResponseDto {
    return {
      id: row.id,
      name: row.name,
      type: row.type,
      openingBalanceMinor: row.openingBalanceMinor,
      status: row.status,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      createdBy: row.creator,
    };
  }
}
