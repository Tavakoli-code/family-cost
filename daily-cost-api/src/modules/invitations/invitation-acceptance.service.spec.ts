import { Logger } from '@nestjs/common';
import { FamilyRole, MemberStatus, Prisma, RecordStatus } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { InvitationAcceptanceService } from './invitation-acceptance.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const CODE = 'K7M2QX9P';
const HOUR = 3_600_000;

const invitation = (over: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  familyId: FAMILY,
  role: FamilyRole.MEMBER,
  createdBy: 'user-creator',
  expiresAt: new Date(Date.now() + HOUR),
  usedAt: null,
  usedBy: null,
  family: { id: FAMILY, name: 'Ahmadi family', status: RecordStatus.ACTIVE },
  ...over,
});

function setup() {
  const tx = {
    invitation: { findUnique: jest.fn(), updateMany: jest.fn() },
    member: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const service = new InvitationAcceptanceService(prisma as never);

  /** A valid, unused invitation and a user who is not a member yet. */
  const happyPath = () => {
    tx.invitation.findUnique.mockResolvedValue(invitation());
    tx.member.findUnique.mockResolvedValue(null);
    tx.member.findFirst.mockResolvedValue({ id: 'creator-member' });
    tx.invitation.updateMany.mockResolvedValue({ count: 1 });
    tx.member.create.mockResolvedValue({ id: 'member-new' });
  };
  return { tx, prisma, service, happyPath };
}

async function failure(promise: Promise<unknown>): Promise<AppException> {
  try {
    await promise;
  } catch (e) {
    return e as AppException;
  }
  throw new Error('expected a rejection');
}

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
});
afterEach(() => jest.restoreAllMocks());

describe('accepting a valid invitation', () => {
  it('claims the code, creates the membership with the invitation role and answers 201 data', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.invitation.findUnique.mockResolvedValue(invitation({ role: FamilyRole.VIEWER }));

    const result = await service.accept('user-1', CODE);

    expect(tx.invitation.updateMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', usedAt: null, expiresAt: { gt: expect.any(Date) } },
      data: { usedAt: expect.any(Date), usedBy: 'user-1' },
    });
    expect(tx.member.create).toHaveBeenCalledWith({
      data: { familyId: FAMILY, userId: 'user-1', role: FamilyRole.VIEWER },
      select: { id: true },
    });
    expect(result).toEqual({
      family: { id: FAMILY, name: 'Ahmadi family' },
      memberId: 'member-new',
      role: FamilyRole.VIEWER,
      joinedAt: expect.any(Date),
    });
  });

  it('runs everything inside one transaction', async () => {
    const { prisma, service, happyPath } = setup();
    happyPath();
    await service.accept('user-1', CODE);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each(['k7m2qx9p', 'K7M2-QX9P', ' k7m2 qx9p '])('accepts the code typed as %p', async (typed) => {
    const { tx, service, happyPath } = setup();
    happyPath();
    await service.accept('user-1', typed);
    expect(tx.invitation.findUnique.mock.calls[0][0].where).toEqual({ code: CODE });
  });

  it('never logs the code', async () => {
    const { service, happyPath } = setup();
    happyPath();
    await service.accept('user-1', CODE);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain(CODE);
    expect(log.mock.calls[0][0]).toContain('inv-1');
  });
});

describe('codes that cannot be used (404 INVITATION_NOT_FOUND)', () => {
  it.each([
    ['malformed', 'abc'],
    ['an ambiguous character', 'K7M2QX90'],
    ['empty after cleaning', ' - '],
  ])('rejects a %s code without touching the database', async (_name, typed) => {
    const { prisma, service } = setup();
    const error = await failure(service.accept('user-1', typed));
    expect(error.code).toBe('INVITATION_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an unknown code', async () => {
    const { tx, service } = setup();
    tx.invitation.findUnique.mockResolvedValue(null);
    const error = await failure(service.accept('user-1', CODE));
    expect(error.code).toBe('INVITATION_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
  });

  it.each([
    ['used by someone else', { usedAt: new Date(), usedBy: 'user-other' }],
    ['expired', { expiresAt: new Date(Date.now() - 1_000) }],
    ['of an archived family', { family: { id: FAMILY, name: 'X', status: RecordStatus.INACTIVE } }],
  ])('rejects a code that is %s, with the same answer', async (_name, over) => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.invitation.findUnique.mockResolvedValue(invitation(over));

    const error = await failure(service.accept('user-1', CODE));

    expect(error.code).toBe('INVITATION_NOT_FOUND');
    expect(error.message).toBe('The invitation code is invalid or has expired');
    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    expect(tx.member.create).not.toHaveBeenCalled();
  });

  it('rejects a code whose creator is no longer a member', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.member.findFirst.mockResolvedValue(null);

    expect((await failure(service.accept('user-1', CODE))).code).toBe('INVITATION_NOT_FOUND');
    expect(tx.member.findFirst).toHaveBeenCalledWith({
      where: { familyId: FAMILY, userId: 'user-creator', status: MemberStatus.ACTIVE },
      select: { id: true },
    });
    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
  });

  it('loses cleanly when another request claimed the code first', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.invitation.updateMany.mockResolvedValue({ count: 0 });

    expect((await failure(service.accept('user-1', CODE))).code).toBe('INVITATION_NOT_FOUND');
    expect(tx.member.create).not.toHaveBeenCalled();
  });
});

describe('members who are already in', () => {
  it('answers 409 ALREADY_MEMBER for an active member and leaves the invitation unused', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.member.findUnique.mockResolvedValue({
      id: 'member-1',
      role: FamilyRole.MEMBER,
      status: MemberStatus.ACTIVE,
      joinedAt: new Date(),
    });

    const error = await failure(service.accept('user-1', CODE));

    expect(error.code).toBe('ALREADY_MEMBER');
    expect(error.getStatus()).toBe(409);
    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
  });

  it('answers a retried request with the same success and no writes', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    const joinedAt = new Date('2026-12-01T10:00:00Z');
    tx.invitation.findUnique.mockResolvedValue(
      invitation({ usedAt: new Date(), usedBy: 'user-1' }),
    );
    tx.member.findUnique.mockResolvedValue({
      id: 'member-1',
      role: FamilyRole.MEMBER,
      status: MemberStatus.ACTIVE,
      joinedAt,
    });

    const result = await service.accept('user-1', CODE);

    expect(result).toEqual({
      family: { id: FAMILY, name: 'Ahmadi family' },
      memberId: 'member-1',
      role: FamilyRole.MEMBER,
      joinedAt,
    });
    expect(tx.invitation.updateMany).not.toHaveBeenCalled();
    expect(tx.member.create).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it('does not treat a used code as a retry when the user is no longer a member', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.invitation.findUnique.mockResolvedValue(
      invitation({ usedAt: new Date(), usedBy: 'user-1' }),
    );
    tx.member.findUnique.mockResolvedValue({
      id: 'member-1',
      role: FamilyRole.MEMBER,
      status: MemberStatus.REMOVED,
      joinedAt: new Date(),
    });
    expect((await failure(service.accept('user-1', CODE))).code).toBe('INVITATION_NOT_FOUND');
  });

  it('answers 409 when the membership appears between the check and the insert', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.member.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion: Prisma.prismaVersion.client,
      }),
    );
    expect((await failure(service.accept('user-1', CODE))).code).toBe('ALREADY_MEMBER');
  });

  it('rethrows unexpected database errors', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.member.create.mockRejectedValue(new Error('connection lost'));
    await expect(service.accept('user-1', CODE)).rejects.toThrow('connection lost');
  });
});

describe('rejoining after being removed', () => {
  const removed = {
    id: 'member-old',
    role: FamilyRole.MEMBER,
    status: MemberStatus.REMOVED,
    joinedAt: new Date('2026-01-01T00:00:00Z'),
  };

  it('reactivates the old row with the invitation role instead of creating a new one', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.invitation.findUnique.mockResolvedValue(invitation({ role: FamilyRole.ADMIN }));
    tx.member.findUnique.mockResolvedValue(removed);
    tx.member.updateMany.mockResolvedValue({ count: 1 });

    const result = await service.accept('user-1', CODE);

    expect(tx.member.updateMany).toHaveBeenCalledWith({
      where: { id: 'member-old', status: MemberStatus.REMOVED },
      data: {
        status: MemberStatus.ACTIVE,
        role: FamilyRole.ADMIN,
        joinedAt: expect.any(Date),
      },
    });
    expect(tx.member.create).not.toHaveBeenCalled();
    expect(result.memberId).toBe('member-old');
    expect(result.role).toBe(FamilyRole.ADMIN);
    expect(result.joinedAt.getTime()).toBeGreaterThan(removed.joinedAt.getTime());
    expect(log.mock.calls[0][0]).toContain('(rejoined)');
  });

  it('answers 409 when someone else reactivated the membership first', async () => {
    const { tx, service, happyPath } = setup();
    happyPath();
    tx.member.findUnique.mockResolvedValue(removed);
    tx.member.updateMany.mockResolvedValue({ count: 0 });
    expect((await failure(service.accept('user-1', CODE))).code).toBe('ALREADY_MEMBER');
  });
});

describe('guessing protection', () => {
  const guess = async (service: InvitationAcceptanceService, userId: string) =>
    failure(service.accept(userId, CODE));

  it('locks a user out after five invalid codes (429 TOO_MANY_REQUESTS)', async () => {
    const { tx, prisma, service } = setup();
    tx.invitation.findUnique.mockResolvedValue(null);

    for (let i = 0; i < 5; i++) {
      expect((await guess(service, 'user-1')).code).toBe('INVITATION_NOT_FOUND');
    }
    expect(prisma.$transaction).toHaveBeenCalledTimes(5);

    const locked = await guess(service, 'user-1');
    expect(locked.code).toBe('TOO_MANY_REQUESTS');
    expect(locked.getStatus()).toBe(429);
    const retryAfter = (locked.details as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(retryAfter).toBeGreaterThan(0);
    expect(retryAfter).toBeLessThanOrEqual(900);
    expect(prisma.$transaction).toHaveBeenCalledTimes(5); // no lookup while locked
  });

  it('blocks even a valid code while locked out', async () => {
    const { tx, service, happyPath } = setup();
    tx.invitation.findUnique.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) await guess(service, 'user-1');

    happyPath();
    expect((await guess(service, 'user-1')).code).toBe('TOO_MANY_REQUESTS');
  });

  it('does not affect other users', async () => {
    const { tx, service, happyPath } = setup();
    tx.invitation.findUnique.mockResolvedValue(null);
    for (let i = 0; i < 5; i++) await guess(service, 'user-1');

    happyPath();
    await expect(service.accept('user-2', CODE)).resolves.toBeDefined();
  });

  it('does not count malformed codes or ALREADY_MEMBER answers', async () => {
    const { tx, service, happyPath } = setup();
    for (let i = 0; i < 10; i++) {
      expect((await failure(service.accept('user-1', 'bad'))).code).toBe('INVITATION_NOT_FOUND');
    }

    happyPath();
    tx.member.findUnique.mockResolvedValue({
      id: 'member-1',
      role: FamilyRole.MEMBER,
      status: MemberStatus.ACTIVE,
      joinedAt: new Date(),
    });
    for (let i = 0; i < 10; i++) {
      expect((await guess(service, 'user-1')).code).toBe('ALREADY_MEMBER');
    }
  });

  it('lets a user who made a few mistakes still join with the right code', async () => {
    const { tx, service, happyPath } = setup();
    tx.invitation.findUnique.mockResolvedValue(null);
    for (let i = 0; i < 4; i++) await guess(service, 'user-1');

    happyPath();
    await expect(service.accept('user-1', CODE)).resolves.toBeDefined();
  });
});