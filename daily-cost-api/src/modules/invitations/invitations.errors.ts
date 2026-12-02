import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import { MAX_OPEN_INVITATIONS_PER_FAMILY } from './invitations.constants';

export const invitationNotFound = () =>
  new AppException(
    ErrorCode.INVITATION_NOT_FOUND,
    'Invitation not found',
    HttpStatus.NOT_FOUND,
  );

export const adminInviteForbidden = () =>
  new AppException(
    ErrorCode.ADMIN_INVITE_FORBIDDEN,
    'Only the owner can invite admins',
    HttpStatus.FORBIDDEN,
  );

export const invitationLimitReached = () =>
  new AppException(
    ErrorCode.INVITATION_LIMIT_REACHED,
    `A family can have at most ${MAX_OPEN_INVITATIONS_PER_FAMILY} open invitations. Revoke one first`,
    HttpStatus.CONFLICT,
    { limit: MAX_OPEN_INVITATIONS_PER_FAMILY },
  );

export const codeGenerationFailed = () =>
  new AppException(
    ErrorCode.INTERNAL_ERROR,
    'Could not generate an invitation code. Try again',
    HttpStatus.INTERNAL_SERVER_ERROR,
  );