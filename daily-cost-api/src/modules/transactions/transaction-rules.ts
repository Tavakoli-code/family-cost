import { CategoryType, RecordStatus, TransactionType } from '@prisma/client';
import { fieldIssue } from '../../common/exceptions/validation-failed';
import type { ValidationDetail } from '../../common/pipes/validation-exception.factory';
import {
  MAX_OCCURRED_AT_AHEAD_MS,
  MIN_OCCURRED_AT,
} from './transactions.constants';

export interface TransactionInput {
  type: TransactionType;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
}

export interface WalletRef {
  id: string;
  status: RecordStatus;
}

export interface CategoryRef {
  id: string;
  type: CategoryType;
  status: RecordStatus;
}

export function validateShape(input: TransactionInput): ValidationDetail[] {
  const issues: ValidationDetail[] = [];

  if (input.type === TransactionType.TRANSFER) {
    if (!input.toWalletId) {
      issues.push(
        fieldIssue(
          'toWalletId',
          'required',
          'toWalletId is required for a transfer',
        ),
      );
    } else if (input.toWalletId === input.walletId) {
      issues.push(
        fieldIssue(
          'toWalletId',
          'differentWallet',
          'The target wallet must be different from the source wallet',
        ),
      );
    }
    if (input.categoryId) {
      issues.push(
        fieldIssue(
          'categoryId',
          'notAllowed',
          'A transfer cannot have a category',
        ),
      );
    }
  } else {
    if (!input.categoryId) {
      issues.push(
        fieldIssue(
          'categoryId',
          'required',
          'categoryId is required for an income or an expense',
        ),
      );
    }
    if (input.toWalletId) {
      issues.push(
        fieldIssue(
          'toWalletId',
          'notAllowed',
          'toWalletId is only for transfers',
        ),
      );
    }
  }
  return issues;
}

export function checkOccurredAt(
  occurredAt: Date,
  now: Date,
): ValidationDetail | null {
  if (Number.isNaN(occurredAt.getTime())) {
    return fieldIssue(
      'occurredAt',
      'invalidDate',
      'occurredAt is not a valid date',
    );
  }
  const tooEarly = occurredAt.getTime() < MIN_OCCURRED_AT.getTime();
  const tooLate =
    occurredAt.getTime() > now.getTime() + MAX_OCCURRED_AT_AHEAD_MS;
  if (tooEarly || tooLate) {
    return fieldIssue(
      'occurredAt',
      'dateRange',
      'occurredAt must be between 2000-01-01 and 24 hours from now',
    );
  }
  return null;
}

export function checkReferences(
  input: TransactionInput,
  wallets: ReadonlyMap<string, WalletRef>,
  category: CategoryRef | null,
): ValidationDetail[] {
  const issues: ValidationDetail[] = [];

  const checkWallet = (field: 'walletId' | 'toWalletId', id: string) => {
    const wallet = wallets.get(id);
    if (!wallet) {
      issues.push(
        fieldIssue(field, 'notFound', 'Wallet not found in this family'),
      );
    } else if (wallet.status !== RecordStatus.ACTIVE) {
      issues.push(fieldIssue(field, 'archived', 'The wallet is archived'));
    }
  };

  checkWallet('walletId', input.walletId);
  if (input.type === TransactionType.TRANSFER && input.toWalletId) {
    checkWallet('toWalletId', input.toWalletId);
  }

  if (input.type !== TransactionType.TRANSFER && input.categoryId) {
    const expected =
      input.type === TransactionType.INCOME
        ? CategoryType.INCOME
        : CategoryType.EXPENSE;
    if (!category) {
      issues.push(
        fieldIssue(
          'categoryId',
          'notFound',
          'Category not found in this family',
        ),
      );
    } else if (category.status !== RecordStatus.ACTIVE) {
      issues.push(
        fieldIssue('categoryId', 'archived', 'The category is archived'),
      );
    } else if (category.type !== expected) {
      issues.push(
        fieldIssue(
          'categoryId',
          'typeMismatch',
          input.type === TransactionType.INCOME
            ? 'An income needs an income category'
            : 'An expense needs an expense category',
        ),
      );
    }
  }
  return issues;
}
