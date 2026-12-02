import { Injectable, Logger } from '@nestjs/common';
import { FamilyRole, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { CreateInvitationDto } from './dto/create-invitation.dto';
import type { InvitationResponseDto } from './dto/invitation-response.dto';
import { generateInvitationCode } from './invitation-code';
import {
  INVITATION_DEFAULT_EXPIRY_HOURS,
  MAX_CODE_GENERATION_ATTEMPTS,
  MAX_OPEN_INVITATIONS_PER_FAMILY,
} from './invitations.constants';
import {
  adminInviteForbidden,
  codeGenerationFailed,
  invitationLimitReached,
  invitationNotFound,
} from './invitations.errors';

export interface InvitationActor {
  userId: string;
  role: FamilyRole;
}

const INVITATION_SELECT = {
  id: true,
  code: true,
  role: true,
  expiresAt: true,
  createdAt: true,
  creator: { select: { id: true, fullName: true } },
} satisfies Prisma.InvitationSelect;

type InvitationRow = Prisma.InvitationGetPayload<{ select: typeof INVITATION_SELECT }>;

const HOUR_MS = 60 * 60 * 1000;

@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(
    familyId: string,
    actor: InvitationActor,
    dto: CreateInvitationDto,
  ): Promise<InvitationResponseDto> {
    const role = dto.role ?? FamilyRole.MEMBER;
    if (role === FamilyRole.ADMIN && actor.role !== FamilyRole.OWNER) {
      throw adminInviteForbidden();
    }

    const open = await this.prisma.invitation.count({ where: this.openWhere(familyId) });
    if (open >= MAX_OPEN_INVITATIONS_PER_FAMILY) throw invitationLimitReached();

    const hours = dto.expiresInHours ?? INVITATION_DEFAULT_EXPIRY_HOURS;
    const expiresAt = new Date(Date.now() + hours * HOUR_MS);

    for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt++) {
      try {
        const row = await this.prisma.invitation.create({
          data: {
            familyId,
            code: this.newCode(),
            role,
            createdBy: actor.userId,
            expiresAt,
          },
          select: INVITATION_SELECT,
        });
        this.logger.log(
          `Invitation ${row.id} (${role}) created for family ${familyId} by user ${actor.userId}`,
        );
        return this.toResponse(row);
      } catch (error) {
        const duplicateCode =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!duplicateCode) throw error;
      }
    }
    throw codeGenerationFailed();
  }

  async list(familyId: string, actor: InvitationActor): Promise<InvitationResponseDto[]> {
    const rows = await this.prisma.invitation.findMany({
      where: { ...this.openWhere(familyId), ...this.visibleTo(actor.role) },
      select: INVITATION_SELECT,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toResponse(row));
  }

  async revoke(familyId: string, invitationId: string, actor: InvitationActor) {
    const { count } = await this.prisma.invitation.deleteMany({
      where: {
        id: invitationId,
        familyId,
        usedAt: null,
        ...this.visibleTo(actor.role),
      },
    });
    if (count === 0) throw invitationNotFound();

    this.logger.log(
      `Invitation ${invitationId} of family ${familyId} revoked by user ${actor.userId}`,
    );
    return { success: true };
  }

  protected newCode(): string {
    return generateInvitationCode();
  }

  private openWhere(familyId: string): Prisma.InvitationWhereInput {
    return { familyId, usedAt: null, expiresAt: { gt: new Date() } };
  }

  private visibleTo(role: FamilyRole): Prisma.InvitationWhereInput {
    return role === FamilyRole.OWNER ? {} : { role: { not: FamilyRole.ADMIN } };
  }

  private toResponse(row: InvitationRow): InvitationResponseDto {
    return {
      id: row.id,
      code: row.code,
      role: row.role,
      expiresAt: row.expiresAt,
      createdAt: row.createdAt,
      createdBy: row.creator,
    };
  }
}