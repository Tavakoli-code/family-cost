import { Logger } from '@nestjs/common';
import { FamilyRole, MemberStatus } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { MembersService, type MemberActor } from './members.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'member-1',
  role: FamilyRole.MEMBER,
  joinedAt: new Date('2026-01-10T00:00:00Z'),
  user: { id: 'user-1', fullName: 'Ali Ahmadi' },
  ...over,
});

const actor = (role: FamilyRole): MemberActor => ({
  userId: `user-${role.toLowerCase()}`,
  memberId: `member-${role.toLowerCase()}`,
  role,
});
const owner = actor(FamilyRole.OWNER);
const admin = actor(FamilyRole.ADMIN);

function setup() {
  const prisma = {
    member: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  return { prisma, service: new MembersService(prisma as never) };
}

async function failure(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected a rejection');
}

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('MembersService.list', () => {
  it('reads only active members of the family and selects no private fields', async () => {
    const { prisma, service } = setup();
    prisma.member.findMany.mockResolvedValue([]);

    await service.list(FAMILY, 'user-1');

    const args = prisma.member.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      familyId: FAMILY,
      status: MemberStatus.ACTIVE,
    });
    expect(JSON.stringify(args.select)).not.toMatch(/email|passwordHash/);
  });

  it('orders owner, admin, member, viewer, then by join date, and flags the caller', async () => {
    const { prisma, service } = setup();
    const at = (day: number) =>
      new Date(`2026-02-${String(day).padStart(2, '0')}T00:00:00Z`);
    prisma.member.findMany.mockResolvedValue([
      row({
        id: 'viewer',
        role: FamilyRole.VIEWER,
        joinedAt: at(1),
        user: { id: 'u-v', fullName: 'V' },
      }),
      row({
        id: 'member-b',
        role: FamilyRole.MEMBER,
        joinedAt: at(5),
        user: { id: 'u-b', fullName: 'B' },
      }),
      row({
        id: 'owner',
        role: FamilyRole.OWNER,
        joinedAt: at(9),
        user: { id: 'u-o', fullName: 'O' },
      }),
      row({
        id: 'member-a',
        role: FamilyRole.MEMBER,
        joinedAt: at(3),
        user: { id: 'u-a', fullName: 'A' },
      }),
      row({
        id: 'admin',
        role: FamilyRole.ADMIN,
        joinedAt: at(7),
        user: { id: 'u-ad', fullName: 'AD' },
      }),
    ]);

    const result = await service.list(FAMILY, 'u-a');

    expect(result.map((m) => m.id)).toEqual([
      'owner',
      'admin',
      'member-a',
      'member-b',
      'viewer',
    ]);
    expect(result.filter((m) => m.isMe).map((m) => m.id)).toEqual(['member-a']);
  });
});

describe('MembersService.changeRole', () => {
  it('changes the role with a guarded update and returns the member', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row());
    prisma.member.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.changeRole(FAMILY, 'member-1', 'ADMIN', owner);

    expect(prisma.member.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'member-1',
        familyId: FAMILY,
        status: MemberStatus.ACTIVE,
        role: FamilyRole.MEMBER,
      },
      data: { role: FamilyRole.ADMIN },
    });
    expect(result).toEqual({
      id: 'member-1',
      role: FamilyRole.ADMIN,
      joinedAt: expect.any(Date),
      user: { id: 'user-1', fullName: 'Ali Ahmadi' },
      isMe: false,
    });
  });

  it('looks the member up inside this family only', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row());
    prisma.member.updateMany.mockResolvedValue({ count: 1 });
    await service.changeRole(FAMILY, 'member-1', 'VIEWER', owner);
    expect(prisma.member.findFirst.mock.calls[0][0].where).toEqual({
      id: 'member-1',
      familyId: FAMILY,
      status: MemberStatus.ACTIVE,
    });
  });

  it('does nothing when the role is already the requested one', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row({ role: FamilyRole.ADMIN }));

    const result = await service.changeRole(FAMILY, 'member-1', 'ADMIN', owner);

    expect(prisma.member.updateMany).not.toHaveBeenCalled();
    expect(result.role).toBe(FamilyRole.ADMIN);
  });

  it("refuses to change the owner's role (403 OWNER_PROTECTED)", async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(
      row({ id: owner.memberId, role: FamilyRole.OWNER }),
    );

    const error = await failure(
      service.changeRole(FAMILY, owner.memberId, 'MEMBER', owner),
    );

    expect(error.code).toBe('OWNER_PROTECTED');
    expect(error.getStatus()).toBe(403);
    expect(prisma.member.updateMany).not.toHaveBeenCalled();
  });

  it('never assigns OWNER, even if validation is bypassed', async () => {
    const { prisma, service } = setup();
    const error = await failure(
      service.changeRole(FAMILY, 'member-1', 'OWNER' as never, owner),
    );
    expect(error.code).toBe('OWNER_PROTECTED');
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('answers an unknown or removed member with 404 MEMBER_NOT_FOUND', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(null);
    const error = await failure(
      service.changeRole(FAMILY, 'nope', 'ADMIN', owner),
    );
    expect(error.code).toBe('MEMBER_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
  });

  it('returns 409 MEMBER_CHANGED when someone changed the member in the meantime', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row());
    prisma.member.updateMany.mockResolvedValue({ count: 0 });
    const error = await failure(
      service.changeRole(FAMILY, 'member-1', 'ADMIN', owner),
    );
    expect(error.code).toBe('MEMBER_CHANGED');
    expect(error.getStatus()).toBe(409);
  });

  it('refuses callers who are not the owner, whatever the permission matrix says', async () => {
    const { prisma, service } = setup();
    for (const role of [
      FamilyRole.ADMIN,
      FamilyRole.MEMBER,
      FamilyRole.VIEWER,
    ]) {
      const error = await failure(
        service.changeRole(FAMILY, 'member-1', 'MEMBER', actor(role)),
      );
      expect(error.code).toBe('FORBIDDEN');
      expect(error.getStatus()).toBe(403);
    }
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });
});

describe('MembersService.remove', () => {
  it.each([
    ['owner removes an admin', owner, FamilyRole.ADMIN],
    ['owner removes a member', owner, FamilyRole.MEMBER],
    ['owner removes a viewer', owner, FamilyRole.VIEWER],
    ['admin removes a member', admin, FamilyRole.MEMBER],
    ['admin removes a viewer', admin, FamilyRole.VIEWER],
  ])('%s', async (_name, who, targetRole) => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row({ role: targetRole }));
    prisma.member.updateMany.mockResolvedValue({ count: 1 });

    expect(await service.remove(FAMILY, 'member-1', who)).toEqual({
      success: true,
    });
    expect(prisma.member.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'member-1',
        familyId: FAMILY,
        status: MemberStatus.ACTIVE,
        role: targetRole,
      },
      data: { status: MemberStatus.REMOVED },
    });
  });

  it('does not let an admin remove another admin (403 ADMIN_REMOVAL_FORBIDDEN)', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row({ role: FamilyRole.ADMIN }));
    const error = await failure(service.remove(FAMILY, 'member-1', admin));
    expect(error.code).toBe('ADMIN_REMOVAL_FORBIDDEN');
    expect(error.getStatus()).toBe(403);
    expect(prisma.member.updateMany).not.toHaveBeenCalled();
  });

  it.each([
    ['the owner is removed by an admin', admin],
    ['the owner is removed by someone else', owner],
  ])('protects the owner when %s (403 OWNER_PROTECTED)', async (_name, who) => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(
      row({ id: 'other-owner-row', role: FamilyRole.OWNER }),
    );
    const error = await failure(service.remove(FAMILY, 'other-owner-row', who));
    expect(error.code).toBe('OWNER_PROTECTED');
    expect(prisma.member.updateMany).not.toHaveBeenCalled();
  });

  it('rejects removing yourself and points to leave (400 SELF_REMOVAL_NOT_ALLOWED)', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(
      row({ id: admin.memberId, role: FamilyRole.ADMIN }),
    );
    const error = await failure(service.remove(FAMILY, admin.memberId, admin));
    expect(error.code).toBe('SELF_REMOVAL_NOT_ALLOWED');
    expect(error.getStatus()).toBe(400);
  });

  it('refuses plain members and viewers even if the permission guard were bypassed', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(row({ role: FamilyRole.VIEWER }));
    for (const role of [FamilyRole.MEMBER, FamilyRole.VIEWER]) {
      const error = await failure(
        service.remove(FAMILY, 'member-1', actor(role)),
      );
      expect(error.code).toBe('FORBIDDEN');
    }
    expect(prisma.member.updateMany).not.toHaveBeenCalled();
  });

  it('answers an unknown member with 404 and a lost race with 409', async () => {
    const { prisma, service } = setup();
    prisma.member.findFirst.mockResolvedValue(null);
    expect((await failure(service.remove(FAMILY, 'nope', owner))).code).toBe(
      'MEMBER_NOT_FOUND',
    );

    prisma.member.findFirst.mockResolvedValue(row());
    prisma.member.updateMany.mockResolvedValue({ count: 0 });
    expect(
      (await failure(service.remove(FAMILY, 'member-1', owner))).code,
    ).toBe('MEMBER_CHANGED');
  });
});

describe('MembersService.leave', () => {
  it.each([FamilyRole.ADMIN, FamilyRole.MEMBER, FamilyRole.VIEWER])(
    'lets a %s leave',
    async (role) => {
      const { prisma, service } = setup();
      const who = actor(role);
      prisma.member.updateMany.mockResolvedValue({ count: 1 });

      expect(await service.leave(FAMILY, who)).toEqual({ success: true });
      expect(prisma.member.updateMany).toHaveBeenCalledWith({
        where: {
          id: who.memberId,
          familyId: FAMILY,
          status: MemberStatus.ACTIVE,
          role: { not: FamilyRole.OWNER },
        },
        data: { status: MemberStatus.REMOVED },
      });
    },
  );

  it('does not let the owner leave (409 OWNER_CANNOT_LEAVE)', async () => {
    const { prisma, service } = setup();
    const error = await failure(service.leave(FAMILY, owner));
    expect(error.code).toBe('OWNER_CANNOT_LEAVE');
    expect(error.getStatus()).toBe(409);
    expect(prisma.member.updateMany).not.toHaveBeenCalled();
  });

  it('answers 404 when the membership is already gone', async () => {
    const { prisma, service } = setup();
    prisma.member.updateMany.mockResolvedValue({ count: 0 });
    expect(
      (await failure(service.leave(FAMILY, actor(FamilyRole.MEMBER)))).code,
    ).toBe('MEMBER_NOT_FOUND');
  });
});
