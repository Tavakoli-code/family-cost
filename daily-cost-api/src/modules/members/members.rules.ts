import { FamilyRole } from '@prisma/client';

export function canRemove(actor: FamilyRole, target: FamilyRole): boolean {
  if (target === FamilyRole.OWNER) return false;
  if (actor === FamilyRole.OWNER) return true;
  if (actor === FamilyRole.ADMIN) {
    return target === FamilyRole.MEMBER || target === FamilyRole.VIEWER;
  }
  return false;
}
