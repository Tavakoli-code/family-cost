import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
} from '@nestjs/swagger';
import {
  ApiMetaDto,
  ApiSuccessEnvelopeDto,
} from '../../../common/swagger/api-envelope.dto';
import {
  apiError,
  apiFamilyNotFound,
  apiUnauthorized,
} from '../../../common/swagger/api-errors';
import { CreateWalletDto } from '../dto/create-wallet.dto';
import { UpdateWalletDto } from '../dto/update-wallet.dto';
import { WalletResponseDto } from '../dto/wallet-response.dto';

// ---------- response envelopes ----------

export class WalletEnvelopeDto {
  @ApiProperty({ type: WalletResponseDto })
  data: WalletResponseDto;

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}

export class WalletListEnvelopeDto {
  @ApiProperty({ type: [WalletResponseDto] })
  data: WalletResponseDto[];

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}

// ---------- shared pieces ----------

const familyIdParam = () =>
  ApiParam({
    name: 'familyId',
    description: 'Id of the family',
    schema: { type: 'string', format: 'uuid' },
  });

const walletIdParam = () =>
  ApiParam({
    name: 'walletId',
    description: 'Id of the wallet',
    schema: { type: 'string', format: 'uuid' },
  });

const forbiddenManage = () =>
  apiError(
    403,
    '`FORBIDDEN`: the caller is a member or viewer. Only the owner and admins can create, change or delete wallets.',
  );

const walletNotFoundOr = () =>
  apiError(
    404,
    [
      '| Code | When |',
      '|---|---|',
      '| `WALLET_NOT_FOUND` | No such wallet in this family, or it was deleted |',
      '| `NOT_FOUND` | The family does not exist, or the caller is not a member of it |',
    ].join('\n'),
  );

const WALLET_TYPES = [
  '| Type | Meaning |',
  '|---|---|',
  '| `CASH` | Cash at home or in a pocket (default) |',
  '| `BANK` | A bank account |',
  '| `MOBILE_MONEY` | A mobile money account |',
  '| `SAVINGS` | Money set aside; counted as savings in reports |',
];

const NAME_RULES =
  'Names are 1 to 60 characters, extra spaces are trimmed and collapsed, and they must be unique within the family, ignoring case (archived wallets count, deleted ones do not).';

// ---------- operations ----------

export const ApiListWallets = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'listFamilyWallets',
      summary: 'List the wallets of a family',
      description: [
        'Returns the family wallets, active ones first, then by creation date (oldest first).',
        '',
        '- **Who can call it:** every member of the family.',
        '- **Archived wallets** (`status: INACTIVE`) are hidden unless you pass `includeArchived=true`. Use the default for pickers when adding a transaction, and `includeArchived=true` for the management screen.',
        '- Deleted wallets are never listed.',
        '- `openingBalanceMinor` is the starting amount. The current balance is not part of this response yet.',
        '- The list is not paginated: a family has few wallets.',
      ].join('\n'),
    }),
    familyIdParam(),
    ApiResponse({
      status: 200,
      description: 'The wallets (possibly an empty list)',
      type: WalletListEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | `includeArchived` is not `true` or `false` |',
        '| `BAD_REQUEST` | `familyId` is not a valid UUID |',
      ].join('\n'),
    ),
    apiFamilyNotFound(),
    apiUnauthorized(),
  );

export const ApiGetWallet = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'getFamilyWallet',
      summary: 'Get one wallet',
      description:
        'Returns a wallet, archived or not. **Who can call it:** every member of the family.',
    }),
    familyIdParam(),
    walletIdParam(),
    ApiResponse({
      status: 200,
      description: 'The wallet',
      type: WalletEnvelopeDto,
    }),
    apiError(
      400,
      'The `familyId` or `walletId` is not a valid UUID (code `BAD_REQUEST`).',
    ),
    walletNotFoundOr(),
    apiUnauthorized(),
  );

export const ApiCreateWallet = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'createFamilyWallet',
      summary: 'Create a wallet',
      description: [
        'Adds a wallet where the family keeps money. **Who can call it:** the owner and admins.',
        '',
        ...WALLET_TYPES,
        '',
        `${NAME_RULES}`,
        '',
        '**Opening balance:** the money already in the wallet when you start tracking, as a whole number in minor units (`0` to `2000000000`). The balance is this amount plus everything recorded afterwards. It can be corrected later with `PATCH`.',
      ].join('\n'),
    }),
    familyIdParam(),
    ApiBody({
      type: CreateWalletDto,
      examples: {
        minimal: {
          summary: 'Just a name (cash, starting at zero)',
          value: { name: 'Home cash' },
        },
        withBalance: {
          summary: 'A bank account with money in it',
          value: {
            name: 'Bank account',
            type: 'BANK',
            openingBalanceMinor: 2500000,
          },
        },
        savings: {
          summary: 'A savings wallet',
          value: { name: 'Savings', type: 'SAVINGS', openingBalanceMinor: 0 },
        },
      },
    }),
    ApiResponse({
      status: 201,
      description: 'The new wallet',
      type: WalletEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | `name` is missing, empty, longer than 60 characters or contains control characters; `type` is unknown; `openingBalanceMinor` is not a whole number from 0 to 2000000000; or there are unknown fields. `details` lists the failing fields and rules |',
        '| `BAD_REQUEST` | `familyId` is not a valid UUID |',
      ].join('\n'),
    ),
    forbiddenManage(),
    apiError(
      409,
      '`WALLET_NAME_TAKEN`: another wallet in the family already has this name (ignoring case). `details.fields` is `["name"]`.',
    ),
    apiFamilyNotFound(),
    apiUnauthorized(),
  );

export const ApiUpdateWallet = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'updateFamilyWallet',
      summary: 'Change or archive a wallet',
      description: [
        'Changes the fields you send; everything else stays as it is. An empty body changes nothing. **Who can call it:** the owner and admins.',
        '',
        `- **Rename:** ${NAME_RULES} Renaming a wallet to its own name in another case is fine.`,
        '- **Type:** can be changed at any time; reports follow the new type.',
        '- **Opening balance:** corrects a wrong starting amount. The balance moves by the same difference.',
        '- **Archive:** `{ "status": "INACTIVE" }`. The wallet disappears from the default list and cannot receive new transactions; its history, balance and past transactions stay. `{ "status": "ACTIVE" }` restores it.',
        '- Use archive, not delete, for a wallet that has transactions.',
      ].join('\n'),
    }),
    familyIdParam(),
    walletIdParam(),
    ApiBody({
      type: UpdateWalletDto,
      examples: {
        rename: { summary: 'Rename', value: { name: 'Household cash' } },
        correct: {
          summary: 'Correct the starting amount',
          value: { openingBalanceMinor: 600000 },
        },
        archive: { summary: 'Archive', value: { status: 'INACTIVE' } },
        restore: {
          summary: 'Restore an archived wallet',
          value: { status: 'ACTIVE' },
        },
      },
    }),
    ApiResponse({
      status: 200,
      description: 'The wallet after the change',
      type: WalletEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | A field is invalid, is `null`, or there are unknown fields |',
        '| `BAD_REQUEST` | `familyId` or `walletId` is not a valid UUID |',
      ].join('\n'),
    ),
    forbiddenManage(),
    walletNotFoundOr(),
    apiError(
      409,
      '`WALLET_NAME_TAKEN`: another wallet in the family already has this name.',
    ),
    apiUnauthorized(),
  );

export const ApiDeleteWallet = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'deleteFamilyWallet',
      summary: 'Delete a wallet',
      description: [
        'Deletes a wallet that was never used. **Who can call it:** the owner and admins.',
        '',
        '- **Only when no transaction uses it**, as the source or as the target of a transfer. Deleted transactions do not count. Otherwise the answer is `409 WALLET_HAS_TRANSACTIONS` with `details.transactionCount`: archive the wallet instead (`PATCH` with `status: INACTIVE`).',
        '- Archived wallets can be deleted too, if they have no transactions.',
        '- A deleted wallet disappears everywhere and its name can be used again. Deleting it twice returns `404`.',
      ].join('\n'),
    }),
    familyIdParam(),
    walletIdParam(),
    ApiResponse({
      status: 200,
      description: 'The wallet was deleted',
      type: ApiSuccessEnvelopeDto,
    }),
    apiError(
      400,
      'The `familyId` or `walletId` is not a valid UUID (code `BAD_REQUEST`).',
    ),
    forbiddenManage(),
    walletNotFoundOr(),
    apiError(
      409,
      '`WALLET_HAS_TRANSACTIONS`: the wallet has transactions and cannot be deleted. `details.transactionCount` holds the number. Archive it instead.',
    ),
    apiUnauthorized(),
  );
