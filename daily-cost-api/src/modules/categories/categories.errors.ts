import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';
import { MAX_CATEGORIES_PER_TYPE } from './categories.constants';

export const categoryNotFound = () =>
  new AppException(
    ErrorCode.CATEGORY_NOT_FOUND,
    'Category not found',
    HttpStatus.NOT_FOUND,
  );

export const categoryNameTaken = () =>
  new AppException(
    ErrorCode.CATEGORY_NAME_TAKEN,
    'An active category of this type already has this name',
    HttpStatus.CONFLICT,
    { fields: ['name'] },
  );

export const categoryNameRequired = () =>
  new AppException(
    ErrorCode.CATEGORY_NAME_REQUIRED,
    'A custom category must have a name. Only default categories can be reset to their translated name',
    HttpStatus.BAD_REQUEST,
  );

export const categoryLimitReached = () =>
  new AppException(
    ErrorCode.CATEGORY_LIMIT_REACHED,
    `A family can have at most ${MAX_CATEGORIES_PER_TYPE} categories of each type, archived ones included`,
    HttpStatus.CONFLICT,
    { limit: MAX_CATEGORIES_PER_TYPE },
  );
