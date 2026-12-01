import { FamilyRole } from '@prisma/client';
import { canRemove } from './members.rules';

const { OWNER, ADMIN, MEMBER, VIEWER } = FamilyRole;

describe('canRemove', () => {
  it.each([
    [OWNER, OWNER, false],
    [OWNER, ADMIN, true],
    [OWNER, MEMBER, true],
    [OWNER, VIEWER, true],
    [ADMIN, OWNER, false],
    [ADMIN, ADMIN, false],
    [ADMIN, MEMBER, true],
    [ADMIN, VIEWER, true],
    [MEMBER, OWNER, false],
    [MEMBER, ADMIN, false],
    [MEMBER, MEMBER, false],
    [MEMBER, VIEWER, false],
    [VIEWER, OWNER, false],
    [VIEWER, ADMIN, false],
    [VIEWER, MEMBER, false],
    [VIEWER, VIEWER, false],
  ])('%s removing %s -> %s', (actor, target, expected) => {
    expect(canRemove(actor, target)).toBe(expected);
  });
});
