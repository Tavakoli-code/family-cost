import { Injectable, Logger } from '@nestjs/common';
import { FamilyRole, MemberStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AssignableRole } from './dto/change-member-role.dto';
import type { MemberResponseDto } from './dto/member-response.dto';
import {
  adminRemovalForbidden,
  memberChanged,
  memberNotFound,
  notAllowedToRemove,
  onlyOwnerCanChangeRoles,
  ownerCannotLeave,
  ownerProtected,
  selfRemovalNotAllowed,
} from './members.errors';
import { canRemove } from './members.rules';

export interface MemberActor {
  userId: string;
  memberId: string;
  role: FamilyRole;
}

const MEMBER_SELECT = {
  id: true,
  role: true,
  joinedAt: true,
  user: { select: { id: true, fullName: true } },
} satisfies Prisma.MemberSelect;

type MemberRow = Prisma.MemberGetPayload<{ select: typeof MEMBER_SELECT }>;

const ROLE_RANK: Record<FamilyRole, number> = {
  OWNER: 0,
  ADMIN: 1,
  MEMBER: 2,
  VIEWER: 3,
};

@Injectable()
export class MembersService {
  private readonly logger = new Logger(MembersService.name);

  constructor(private readonly prisma: PrismaService) {}

  async list(
    familyId: string,
    currentUserId: string,
  ): Promise<MemberResponseDto[]> {
    const rows = await this.prisma.member.findMany({
      where: { familyId, status: MemberStatus.ACTIVE },
      select: MEMBER_SELECT,
      orderBy: { joinedAt: 'asc' },
    });

    return rows
      .sort(
        (a, b) =>
          ROLE_RANK[a.role] - ROLE_RANK[b.role] ||
          a.joinedAt.getTime() - b.joinedAt.getTime(),
      )
      .map((row) => this.toResponse(row, currentUserId));
  }

  async changeRole(
    familyId: string,
    memberId: string,
    role: AssignableRole,
    actor: MemberActor,
  ): Promise<MemberResponseDto> {
    if (actor.role !== FamilyRole.OWNER) throw onlyOwnerCanChangeRoles();

    if ((role as FamilyRole) === FamilyRole.OWNER) {
      throw ownerProtected('Ownership cannot be assigned');
    }

    const target = await this.getActiveMember(familyId, memberId);
    if (target.role === FamilyRole.OWNER) {
      throw ownerProtected("The owner's role cannot be changed");
    }
    if (target.role === role) return this.toResponse(target, actor.userId);

    const { count } = await this.prisma.member.updateMany({
      where: {
        id: target.id,
        familyId,
        status: MemberStatus.ACTIVE,
        role: target.role,
      },
      data: { role },
    });
    if (count === 0) throw memberChanged();

    this.logger.log(
      `Member ${target.id} of family ${familyId}: ${target.role} -> ${role} by user ${actor.userId}`,
    );
    return this.toResponse({ ...target, role }, actor.userId);
  }

  async remove(familyId: string, memberId: string, actor: MemberActor) {
    const target = await this.getActiveMember(familyId, memberId);

    if (target.id === actor.memberId) throw selfRemovalNotAllowed();
    if (target.role === FamilyRole.OWNER) {
      throw ownerProtected('The owner cannot be removed');
    }
    if (!canRemove(actor.role, target.role)) {
      throw actor.role === FamilyRole.ADMIN
        ? adminRemovalForbidden()
        : notAllowedToRemove();
    }

    const { count } = await this.prisma.member.updateMany({
      where: {
        id: target.id,
        familyId,
        status: MemberStatus.ACTIVE,
        role: target.role,
      },
      data: { status: MemberStatus.REMOVED },
    });
    if (count === 0) throw memberChanged();

    this.logger.log(
      `Member ${target.id} (user ${target.user.id}) removed from family ${familyId} by user ${actor.userId}`,
    );
    return { success: true };
  }

  async leave(familyId: string, actor: MemberActor) {
    if (actor.role === FamilyRole.OWNER) throw ownerCannotLeave();

    const { count } = await this.prisma.member.updateMany({
      where: {
        id: actor.memberId,
        familyId,
        status: MemberStatus.ACTIVE,
        role: { not: FamilyRole.OWNER },
      },
      data: { status: MemberStatus.REMOVED },
    });
    if (count === 0) throw memberNotFound();

    this.logger.log(
      `User ${actor.userId} left family ${familyId} (member ${actor.memberId})`,
    );
    return { success: true };
  }

  private async getActiveMember(
    familyId: string,
    memberId: string,
  ): Promise<MemberRow> {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, familyId, status: MemberStatus.ACTIVE },
      select: MEMBER_SELECT,
    });
    if (!member) throw memberNotFound();
    return member;
  }

  private toResponse(row: MemberRow, currentUserId: string): MemberResponseDto {
    return {
      id: row.id,
      role: row.role,
      joinedAt: row.joinedAt,
      user: row.user,
      isMe: row.user.id === currentUserId,
    };
  }
}
