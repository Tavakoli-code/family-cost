import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
} from '@nestjs/swagger';
import { ApiMetaDto } from '../../../common/swagger/api-envelope.dto';
import {
  apiError,
  apiFamilyNotFound,
  apiUnauthorized,
} from '../../../common/swagger/api-errors';
import { CreateTransactionDto } from '../dto/create-transaction.dto';
import { TransactionResponseDto } from '../dto/transaction-response.dto';

// ---------- response envelope ----------

export class TransactionEnvelopeDto {
  @ApiProperty({ type: TransactionResponseDto })
  data: TransactionResponseDto;

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}

// ---------- examples ----------

const WALLET_ID = '6f1c2a4e-0b7d-4c1a-9a55-1d2e3f4a5b6c';
const BANK_ID = '9b3e7d10-52aa-4f0e-8c61-7a4d2e9f1c03';
const FOOD_ID = '1c8f5a22-7e43-4d9b-b0a6-3f6e8d2c4a71';
const SALARY_ID = '4d2a9e65-1b08-4c37-a5f2-8e7c3b1d6f90';

// ---------- operation ----------

export const ApiCreateTransaction = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'createFamilyTransaction',
      summary: 'Record an income, an expense or a transfer',
      description: [
        'Adds an entry to the family ledger. Wallet balances change immediately: they are always calculated from the ledger (see the wallet endpoints).',
        '',
        '- **Who can call it:** the owner, admins and members. Viewers cannot.',
        '- The new transaction is attributed to the caller (`createdBy`); it cannot be set.',
        '',
        '**Which fields each type needs**',
        '',
        '| `type` | `walletId` | `toWalletId` | `categoryId` |',
        '|---|---|---|---|',
        '| `INCOME` | the wallet that receives the money | not allowed | required, an `INCOME` category |',
        '| `EXPENSE` | the wallet the money is spent from | not allowed | required, an `EXPENSE` category |',
        '| `TRANSFER` | the wallet the money is taken from | required, a **different** wallet | not allowed |',
        '',
        '**Amount.** `amountMinor` is a positive whole number in minor units (1 to 2000000000). The sign comes from `type`; never send a negative amount. A wallet may go below zero: there is no overdraft rule.',
        '',
        '**Date.** `occurredAt` is when it happened, ISO 8601 **with seconds and a time zone** (`2026-12-04T09:30:00+04:30` or `...Z`). A date without a time zone is rejected because it is ambiguous. Allowed range: 2000-01-01 to 24 hours from now. It is stored as UTC; the app converts Jalali or Gregorian days to timestamps.',
        '',
        '**Wallets and categories** must belong to this family and be active (not archived). The category type must match. A wallet or category of another family is reported exactly like an unknown id, so nothing about other families can be learned. The wallets are locked while the transaction is written, so a wallet cannot be deleted at the same moment.',
        '',
        '**Every rule violation is a `400 VALIDATION_FAILED`** with `details: [{ field, issues: [{ rule, message }] }]`, and all problems found are listed together. Show a localized message per `field` and `rule`.',
      ].join('\n'),
    }),
    ApiParam({
      name: 'familyId',
      description: 'Id of the family',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiBody({
      type: CreateTransactionDto,
      examples: {
        expense: {
          summary: 'An expense',
          value: {
            type: 'EXPENSE',
            walletId: WALLET_ID,
            categoryId: FOOD_ID,
            amountMinor: 45000,
            occurredAt: '2026-12-04T09:30:00+04:30',
            note: 'Vegetables and bread',
          },
        },
        income: {
          summary: 'An income',
          value: {
            type: 'INCOME',
            walletId: BANK_ID,
            categoryId: SALARY_ID,
            amountMinor: 2500000,
            occurredAt: '2026-12-01T08:00:00Z',
          },
        },
        transfer: {
          summary: 'A transfer between two wallets (no category)',
          value: {
            type: 'TRANSFER',
            walletId: WALLET_ID,
            toWalletId: BANK_ID,
            amountMinor: 500000,
            occurredAt: '2026-12-04T10:00:00+04:30',
            note: 'To the bank',
          },
        },
      },
    }),
    ApiResponse({
      status: 201,
      description: 'The recorded transaction',
      type: TransactionEnvelopeDto,
    }),
    apiError(
      400,
      [
        '`VALIDATION_FAILED`. `details` lists every problem as `field` + `rule`:',
        '',
        '| field | rule | when |',
        '|---|---|---|',
        '| `type` | `isEnum` | missing, or not `INCOME`, `EXPENSE` or `TRANSFER` |',
        '| `walletId`, `toWalletId`, `categoryId` | `isUuid` | not a UUID |',
        '| `amountMinor` | `isInt`, `min`, `max` | not a whole number from 1 to 2000000000 |',
        '| `occurredAt` | `matches`, `isIso8601` | not ISO 8601 with seconds and a time zone, or not a real date |',
        '| `occurredAt` | `dateRange` | before 2000-01-01 or more than 24 hours ahead |',
        '| `occurredAt` | `invalidDate` | matches the format but is not a valid date (for example an impossible offset) |',
        '| `note` | `maxLength`, `matches`, `isString` | longer than 500 characters, or contains control characters |',
        '| `categoryId` | `required` | an income or expense without a category |',
        '| `categoryId` | `notAllowed` | a transfer with a category |',
        '| `toWalletId` | `required` | a transfer without a target wallet |',
        '| `toWalletId` | `notAllowed` | an income or expense with a target wallet |',
        '| `toWalletId` | `differentWallet` | a transfer to the same wallet |',
        '| `walletId`, `toWalletId` | `notFound` | no such wallet in this family (also for wallets of other families) |',
        '| `walletId`, `toWalletId` | `archived` | the wallet is archived |',
        '| `categoryId` | `notFound` | no such category in this family (also for categories of other families) |',
        '| `categoryId` | `archived` | the category is archived |',
        '| `categoryId` | `typeMismatch` | an income with an expense category, or the other way round |',
        '| any other field | `whitelistValidation` | unknown fields such as `familyId`, `createdBy`, `status` or `version` cannot be sent |',
        '',
        'The rules between fields (`required`, `notAllowed`, `differentWallet`, `dateRange`) are checked first; the wallet and category rules only when those pass.',
      ].join('\n'),
    ),
    apiError(
      403,
      '`FORBIDDEN`: the caller is a viewer. Owners, admins and members can record transactions.',
    ),
    apiFamilyNotFound(),
    apiUnauthorized(),
  );
