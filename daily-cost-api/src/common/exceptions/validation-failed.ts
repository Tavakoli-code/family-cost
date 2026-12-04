import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../constants/error-codes';
import type { ValidationDetail } from '../pipes/validation-exception.factory';
import { AppException } from './app.exception';

export function validationFailed(details: ValidationDetail[]): AppException {
  return new AppException(
    ErrorCode.VALIDATION_FAILED,
    'Validation failed',
    HttpStatus.BAD_REQUEST,
    details,
  );
}

export const fieldIssue = (
  field: string,
  rule: string,
  message: string,
): ValidationDetail => ({
  field,
  issues: [{ rule, message }],
});
