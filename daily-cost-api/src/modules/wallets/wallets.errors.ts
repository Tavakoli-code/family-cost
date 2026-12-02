import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../../common/constants/error-codes';
import { AppException } from '../../common/exceptions/app.exception';

export const walletNotFound = () =>
  new AppException(
    ErrorCode.WALLET_NOT_FOUND,
    'Wallet not found',
    HttpStatus.NOT_FOUND,
  );

export const walletNameTaken = () =>
  new AppException(
    ErrorCode.WALLET_NAME_TAKEN,
    'A wallet with this name already exists in the family',
    HttpStatus.CONFLICT,
    { fields: ['name'] },
  );

export const walletHasTransactions = (transactionCount: number) =>
  new AppException(
    ErrorCode.WALLET_HAS_TRANSACTIONS,
    'This wallet has transactions and cannot be deleted. Archive it instead',
    HttpStatus.CONFLICT,
    { transactionCount },
  );
