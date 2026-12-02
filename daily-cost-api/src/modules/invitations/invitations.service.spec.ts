import { Logger } from '@nestjs/common';
import { FamilyRole, Prisma } from '@prisma/client';
import { AppException } from '../../common/exceptions/app.exception';
import { InvitationsService, type InvitationActor } from './invitations.service';

const FAMILY = '00000000-0000-4000-8000-0000000000f1';
const HOUR = 3_600_000;

const owner: InvitationActor = { userId: 'user-owner', role: FamilyRole.OWNER };
const admin: InvitationActor = { userId: 'user-admin', role: FamilyRole.ADMIN };

const row = (over: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  code: 'K7M2QX9P',
  role: FamilyRole.MEMBER,
  expiresAt: new Date('2026-12-05T10:00:00Z'),
  createdAt: new Date('2026-12-02T10:00:00Z'),
  creator: { id: 'user-owner', fullName: 'Ali Ahmadi' },
  ...over,
});

const duplicateCode = () =>
  new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: Prisma.prismaVersion.client,
  });

function setup() {
  const prisma = {
    invitation: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      findMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const service = new InvitationsService(prisma as never);
  const newCode = jest
    .spyOn(service as unknown as { newCode: () => string }, 'newCode')
    .mockReturnValue('K7M2QX9P');
  return { prisma, service, newCode };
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

describe('InvitationsService.create', () => {
  it('defaults to a MEMBER invitation that lasts 72 hours', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row());

    const before = Date.now();
    await service.create(FAMILY, owner, {});

    const data = prisma.invitation.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      familyId: FAMILY,
      code: 'K7M2QX9P',
      role: FamilyRole.MEMBER,
      createdBy: 'user-owner',
    });
    const lifetime = data.expiresAt.getTime() - before;
    expect(lifetime).toBeGreaterThanOrEqual(72 * HOUR);
    expect(lifetime).toBeLessThan(72 * HOUR + 5_000);
  });

  it('uses the requested role and lifetime', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row({ role: FamilyRole.VIEWER }));

    const before = Date.now();
    await service.create(FAMILY, admin, { role: 'VIEWER', expiresInHours: 24 });

    const data = prisma.invitation.create.mock.calls[0][0].data;
    expect(data.role).toBe(FamilyRole.VIEWER);
    expect(data.expiresAt.getTime() - before).toBeGreaterThanOrEqual(24 * HOUR);
    expect(data.expiresAt.getTime() - before).toBeLessThan(24 * HOUR + 5_000);
  });

  it('returns the invitation with its creator', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row());

    expect(await service.create(FAMILY, owner, {})).toEqual({
      id: 'inv-1',
      code: 'K7M2QX9P',
      role: FamilyRole.MEMBER,
      expiresAt: expect.any(Date),
      createdAt: expect.any(Date),
      createdBy: { id: 'user-owner', fullName: 'Ali Ahmadi' },
    });
  });

  it('lets the owner invite admins', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row({ role: FamilyRole.ADMIN }));
    await expect(service.create(FAMILY, owner, { role: 'ADMIN' })).resolves.toBeDefined();
  });

  it.each(['MEMBER', 'VIEWER'] as const)('lets an admin invite a %s', async (role) => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row({ role }));
    await expect(service.create(FAMILY, admin, { role })).resolves.toBeDefined();
  });

  it('does not let an admin invite an admin (403 ADMIN_INVITE_FORBIDDEN)', async () => {
    const { prisma, service } = setup();
    const error = await failure(service.create(FAMILY, admin, { role: 'ADMIN' }));
    expect(error.code).toBe('ADMIN_INVITE_FORBIDDEN');
    expect(error.getStatus()).toBe(403);
    expect(prisma.invitation.count).not.toHaveBeenCalled();
    expect(prisma.invitation.create).not.toHaveBeenCalled();
  });

  it('refuses the 21st open invitation (409 INVITATION_LIMIT_REACHED)', async () => {
    const { prisma, service } = setup();
    prisma.invitation.count.mockResolvedValue(20);

    const error = await failure(service.create(FAMILY, owner, {}));

    expect(error.code).toBe('INVITATION_LIMIT_REACHED');
    expect(error.getStatus()).toBe(409);
    expect(error.details).toEqual({ limit: 20 });
    expect(prisma.invitation.create).not.toHaveBeenCalled();
  });

  it('allows the 20th and counts only unused, unexpired invitations of this family', async () => {
    const { prisma, service } = setup();
    prisma.invitation.count.mockResolvedValue(19);
    prisma.invitation.create.mockResolvedValue(row());

    await service.create(FAMILY, owner, {});

    expect(prisma.invitation.count).toHaveBeenCalledWith({
      where: { familyId: FAMILY, usedAt: null, expiresAt: { gt: expect.any(Date) } },
    });
  });

  it('tries another code when one already exists', async () => {
    const { prisma, service, newCode } = setup();
    newCode.mockReturnValueOnce('AAAAAAAA').mockReturnValueOnce('BBBBBBBB').mockReturnValue('CCCCCCCC');
    prisma.invitation.create
      .mockRejectedValueOnce(duplicateCode())
      .mockRejectedValueOnce(duplicateCode())
      .mockResolvedValue(row({ code: 'CCCCCCCC' }));

    const result = await service.create(FAMILY, owner, {});

    expect(prisma.invitation.create).toHaveBeenCalledTimes(3);
    expect(result.code).toBe('CCCCCCCC');
  });

  it('gives up after five collisions (500)', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockRejectedValue(duplicateCode());

    const error = await failure(service.create(FAMILY, owner, {}));

    expect(prisma.invitation.create).toHaveBeenCalledTimes(5);
    expect(error.getStatus()).toBe(500);
  });

  it('rethrows other database errors right away', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockRejectedValue(new Error('connection lost'));
    await expect(service.create(FAMILY, owner, {})).rejects.toThrow('connection lost');
    expect(prisma.invitation.create).toHaveBeenCalledTimes(1);
  });

  it('never writes the code to the logs', async () => {
    const { prisma, service } = setup();
    prisma.invitation.create.mockResolvedValue(row());
    await service.create(FAMILY, owner, {});
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain('K7M2QX9P');
  });
});

describe('InvitationsService.list', () => {
  it('lists open invitations of the family, newest first', async () => {
    const { prisma, service } = setup();
    prisma.invitation.findMany.mockResolvedValue([row(), row({ id: 'inv-2' })]);

    const result = await service.list(FAMILY, owner);

    const args = prisma.invitation.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      familyId: FAMILY,
      usedAt: null,
      expiresAt: { gt: expect.any(Date) },
    });
    expect(args.orderBy).toEqual({ createdAt: 'desc' });
    expect(result.map((i) => i.id)).toEqual(['inv-1', 'inv-2']);
  });

  it('shows the owner every role, including ADMIN invitations', async () => {
    const { prisma, service } = setup();
    prisma.invitation.findMany.mockResolvedValue([]);
    await service.list(FAMILY, owner);
    expect(prisma.invitation.findMany.mock.calls[0][0].where).not.toHaveProperty('role');
  });

  it('hides ADMIN invitations from admins', async () => {
    const { prisma, service } = setup();
    prisma.invitation.findMany.mockResolvedValue([]);
    await service.list(FAMILY, admin);
    expect(prisma.invitation.findMany.mock.calls[0][0].where.role).toEqual({
      not: FamilyRole.ADMIN,
    });
  });

  it('selects the creator name but nothing private', async () => {
    const { prisma, service } = setup();
    prisma.invitation.findMany.mockResolvedValue([]);
    await service.list(FAMILY, owner);
    expect(JSON.stringify(prisma.invitation.findMany.mock.calls[0][0].select)).not.toMatch(
      /email|passwordHash/,
    );
  });
});

describe('InvitationsService.revoke', () => {
  it('deletes an unused invitation of this family', async () => {
    const { prisma, service } = setup();
    prisma.invitation.deleteMany.mockResolvedValue({ count: 1 });

    expect(await service.revoke(FAMILY, 'inv-1', owner)).toEqual({ success: true });
    expect(prisma.invitation.deleteMany).toHaveBeenCalledWith({
      where: { id: 'inv-1', familyId: FAMILY, usedAt: null },
    });
  });

  it('never touches ADMIN invitations when an admin revokes', async () => {
    const { prisma, service } = setup();
    prisma.invitation.deleteMany.mockResolvedValue({ count: 1 });
    await service.revoke(FAMILY, 'inv-1', admin);
    expect(prisma.invitation.deleteMany.mock.calls[0][0].where.role).toEqual({
      not: FamilyRole.ADMIN,
    });
  });

  it('answers 404 INVITATION_NOT_FOUND when nothing matches', async () => {
    const { prisma, service } = setup();
    prisma.invitation.deleteMany.mockResolvedValue({ count: 0 });
    const error = await failure(service.revoke(FAMILY, 'inv-1', owner));
    expect(error.code).toBe('INVITATION_NOT_FOUND');
    expect(error.getStatus()).toBe(404);
  });

  it('logs the revocation without a code', async () => {
    const { prisma, service } = setup();
    prisma.invitation.deleteMany.mockResolvedValue({ count: 1 });
    await service.revoke(FAMILY, 'inv-1', owner);
    expect(log.mock.calls[0][0]).toContain('inv-1');
  });
});