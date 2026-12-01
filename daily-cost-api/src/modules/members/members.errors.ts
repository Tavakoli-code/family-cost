import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';

export const memberNotFound = () =>
  new AppException(
    ErrorCode.MEMBER_NOT_FOUND,
    'Member not found',
    HttpStatus.NOT_FOUND,
  );

export const ownerProtected = (message: string) =>
  new AppException(ErrorCode.OWNER_PROTECTED, message, HttpStatus.FORBIDDEN);

export const adminRemovalForbidden = () =>
  new AppException(
    ErrorCode.ADMIN_REMOVAL_FORBIDDEN,
    'Only the owner can remove an admin',
    HttpStatus.FORBIDDEN,
  );

export const notAllowedToRemove = () =>
  new AppException(
    ErrorCode.FORBIDDEN,
    'You do not have permission to remove this member',
    HttpStatus.FORBIDDEN,
  );

export const selfRemovalNotAllowed = () =>
  new AppException(
    ErrorCode.SELF_REMOVAL_NOT_ALLOWED,
    'You cannot remove yourself. Use "leave" instead',
    HttpStatus.BAD_REQUEST,
  );

export const ownerCannotLeave = () =>
  new AppException(
    ErrorCode.OWNER_CANNOT_LEAVE,
    'The owner cannot leave the family. Delete the family instead',
    HttpStatus.CONFLICT,
  );

export const memberChanged = () =>
  new AppException(
    ErrorCode.MEMBER_CHANGED,
    'This member was changed by someone else. Refresh and try again',
    HttpStatus.CONFLICT,
  );

export const onlyOwnerCanChangeRoles = () =>
  new AppException(
    ErrorCode.FORBIDDEN,
    'Only the owner can change roles',
    HttpStatus.FORBIDDEN,
  );
