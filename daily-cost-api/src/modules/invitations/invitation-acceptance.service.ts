import { Injectable, Logger } from '@nestjs/common';
import { FamilyRole, MemberStatus, Prisma, RecordStatus } from '@prisma/client';
import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import { AttemptLimiter } from '../../common/utils/attempt-limiter';
import { PrismaService } from '../../prisma/prisma.service';
import { normalizeInvitationCode } from './invitation-code';
import {
  FAILED_ACCEPT_WINDOW_MS,
  MAX_FAILED_ACCEPT_ATTEMPTS,
} from './invitations.constants';
import {
  alreadyMember,
  invitationInvalid,
  tooManyAttempts,
} from './invitations.errors';
import { AcceptedInvitationResponseDto } from './dto/accepted-invitation-response.dto';

interface JoinOutcome {
  result: AcceptedInvitationResponseDto;
  invitationId: string;
  rejoined: boolean;
  replay: boolean;
}

@Injectable()
export class InvitationAcceptanceService {
  private readonly logger = new Logger(InvitationAcceptanceService.name);

  private readonly limiter = new AttemptLimiter(
    MAX_FAILED_ACCEPT_ATTEMPTS,
    FAILED_ACCEPT_WINDOW_MS,
  );

  constructor(private readonly prisma: PrismaService) {}

  async accept(userId: string, rawCode: string): Promise<AcceptedInvitationResponseDto> {
    const wait = this.limiter.retryAfterSeconds(userId);
    if (wait > 0) throw tooManyAttempts(wait);

    const code = normalizeInvitationCode(rawCode);
    if (!code) throw invitationInvalid();

    try {
      const outcome = await this.prisma.$transaction((tx) => this.join(tx, userId, code));

      if (!outcome.replay) {
        this.logger.log(
          `Invitation ${outcome.invitationId} accepted by user ${userId} for family ${outcome.result.family.id}` +
            (outcome.rejoined ? ' (rejoined)' : ''),
        );
      }
      return outcome.result;
    } catch (error) {
      if (error instanceof AppException && error.code === ErrorCode.INVITATION_NOT_FOUND) {
        this.limiter.recordFailure(userId);
      }
      throw error;
    }
  }

  private async join(
    tx: Prisma.TransactionClient,
    userId: string,
    code: string,
  ): Promise<JoinOutcome> {
    const now = new Date();

    const invitation = await tx.invitation.findUnique({
      where: { code },
      select: {
        id: true,
        familyId: true,
        role: true,
        createdBy: true,
        expiresAt: true,
        usedAt: true,
        usedBy: true,
        family: { select: { id: true, name: true, status: true } },
      },
    });
    if (!invitation || invitation.family.status !== RecordStatus.ACTIVE) {
      throw invitationInvalid();
    }

    const existing = await tx.member.findUnique({
      where: { familyId_userId: { familyId: invitation.familyId, userId } },
      select: { id: true, role: true, status: true, joinedAt: true },
    });

    if (invitation.usedAt) {
      if (invitation.usedBy === userId && existing?.status === MemberStatus.ACTIVE) {
        return {
          result: this.toResult(invitation.family, existing),
          invitationId: invitation.id,
          rejoined: false,
          replay: true,
        };
      }
      throw invitationInvalid();
    }
    if (invitation.expiresAt <= now) throw invitationInvalid();

    const creatorStillMember = await tx.member.findFirst({
      where: {
        familyId: invitation.familyId,
        userId: invitation.createdBy,
        status: MemberStatus.ACTIVE,
      },
      select: { id: true },
    });
    if (!creatorStillMember) throw invitationInvalid();

    if (existing?.status === MemberStatus.ACTIVE) throw alreadyMember();

    const claimed = await tx.invitation.updateMany({
      where: { id: invitation.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now, usedBy: userId },
    });
    if (claimed.count === 0) throw invitationInvalid();

    let memberId: string;
    if (existing) {
      const reactivated = await tx.member.updateMany({
        where: { id: existing.id, status: MemberStatus.REMOVED },
        data: { status: MemberStatus.ACTIVE, role: invitation.role, joinedAt: now },
      });
      if (reactivated.count === 0) throw alreadyMember();
      memberId = existing.id;
    } else {
      try {
        const created = await tx.member.create({
          data: { familyId: invitation.familyId, userId, role: invitation.role },
          select: { id: true },
        });
        memberId = created.id;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw alreadyMember();
        }
        throw error;
      }
    }

    return {
      result: this.toResult(invitation.family, {
        id: memberId,
        role: invitation.role,
        joinedAt: now,
      }),
      invitationId: invitation.id,
      rejoined: existing !== null,
      replay: false,
    };
  }

  private toResult(
    family: { id: string; name: string },
    member: { id: string; role: FamilyRole; joinedAt: Date },
  ): AcceptedInvitationResponseDto {
    return {
      family: { id: family.id, name: family.name },
      memberId: member.id,
      role: member.role,
      joinedAt: member.joinedAt,
    };
  }
}