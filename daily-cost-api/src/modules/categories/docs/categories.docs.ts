import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
} from '@nestjs/swagger';
import { CategoryType } from '@prisma/client';
import { DEFAULT_CATEGORIES } from '../../../common/constants/default-categories';
import { ApiMetaDto } from '../../../common/swagger/api-envelope.dto';
import {
  apiError,
  apiFamilyNotFound,
  apiUnauthorized,
} from '../../../common/swagger/api-errors';
import { MAX_CATEGORIES_PER_TYPE } from '../categories.constants';
import { CategoryResponseDto } from '../dto/category-response.dto';
import { CreateCategoryDto } from '../dto/create-category.dto';
import { UpdateCategoryDto } from '../dto/update-category.dto';

// ---------- response envelopes ----------

export class CategoryEnvelopeDto {
  @ApiProperty({ type: CategoryResponseDto })
  data: CategoryResponseDto;

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}

export class CategoryListEnvelopeDto {
  @ApiProperty({ type: [CategoryResponseDto] })
  data: CategoryResponseDto[];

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

const categoryIdParam = () =>
  ApiParam({
    name: 'categoryId',
    description: 'Id of the category',
    schema: { type: 'string', format: 'uuid' },
  });

const forbiddenManage = () =>
  apiError(
    403,
    '`FORBIDDEN`: the caller is a member or viewer. Only the owner and admins can create or change categories.',
  );

const categoryNotFoundOr = () =>
  apiError(
    404,
    [
      '| Code | When |',
      '|---|---|',
      '| `CATEGORY_NOT_FOUND` | No such category in this family |',
      '| `NOT_FOUND` | The family does not exist, or the caller is not a member of it |',
    ].join('\n'),
  );

const defaultKeys = (type: CategoryType) =>
  DEFAULT_CATEGORIES.filter((c) => c.type === type)
    .map((c) => `\`${c.nameKey}\``)
    .join(', ');

const SHOWING_A_CATEGORY = [
  '**Showing a category.** The server never translates. Use `name` when it is not `null`; otherwise translate `nameKey` into the language of the user (Dari, Pashto or English).',
  '',
  '- **Custom categories** are created by members: they always have a `name` and `nameKey` is `null`.',
  '- **Default categories** (`isDefault: true`) are copied into every family when it is created. They have a `nameKey` and no `name`, until someone renames them. Renaming never changes the `nameKey`.',
];

const NAME_RULES =
  'Names are 1 to 60 characters, extra spaces are trimmed and collapsed, and they must be unique among the **active** categories of the same type, ignoring case. Names of archived categories can be reused. Only explicit names are compared: the translated names of default categories live in the apps, so a custom `Food` can exist next to the default one.';

// ---------- operations ----------

export const ApiListCategories = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'listFamilyCategories',
      summary: 'List the categories of a family',
      description: [
        'Returns the family categories, active ones first, then by type, `sortOrder` and creation date.',
        '',
        '- **Who can call it:** every member of the family.',
        '- **`type`** limits the list to `EXPENSE` or `INCOME`. Use it for the picker when adding a transaction.',
        '- **Archived categories** are hidden unless you pass `includeArchived=true`. Use the default for pickers, and `includeArchived=true` for the management screen.',
        `- The list is not paginated: a family has at most ${MAX_CATEGORIES_PER_TYPE} categories of each type.`,
        '',
        ...SHOWING_A_CATEGORY,
        '',
        '**Default categories** every family gets:',
        '',
        `- Expense: ${defaultKeys(CategoryType.EXPENSE)}`,
        `- Income: ${defaultKeys(CategoryType.INCOME)}`,
      ].join('\n'),
    }),
    familyIdParam(),
    ApiResponse({
      status: 200,
      description: 'The categories (possibly an empty list)',
      type: CategoryListEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | `type` is not `INCOME` or `EXPENSE`, or `includeArchived` is not `true` or `false` |',
        '| `BAD_REQUEST` | `familyId` is not a valid UUID |',
      ].join('\n'),
    ),
    apiFamilyNotFound(),
    apiUnauthorized(),
  );

export const ApiGetCategory = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'getFamilyCategory',
      summary: 'Get one category',
      description: [
        'Returns a category, archived or not. **Who can call it:** every member of the family.',
        '',
        ...SHOWING_A_CATEGORY,
      ].join('\n'),
    }),
    familyIdParam(),
    categoryIdParam(),
    ApiResponse({
      status: 200,
      description: 'The category',
      type: CategoryEnvelopeDto,
    }),
    apiError(
      400,
      'The `familyId` or `categoryId` is not a valid UUID (code `BAD_REQUEST`).',
    ),
    categoryNotFoundOr(),
    apiUnauthorized(),
  );

export const ApiCreateCategory = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'createFamilyCategory',
      summary: 'Create a custom category',
      description: [
        'Adds a category the family needs on top of the defaults. **Who can call it:** the owner and admins.',
        '',
        `- ${NAME_RULES}`,
        '- **`type`** is `EXPENSE` or `INCOME` and cannot be changed later: transactions must match the type of their category.',
        '- **`icon`** is optional: a Material icon name (lowercase letters, digits and underscores).',
        '- The new category goes to the end of its type.',
        `- A family can have at most ${MAX_CATEGORIES_PER_TYPE} categories of each type, archived ones included, because categories are never deleted. To reuse an archived category, restore it with \`PATCH\`.`,
        '',
        '`nameKey`, `status` and `sortOrder` cannot be sent: they are rejected as unknown fields.',
      ].join('\n'),
    }),
    familyIdParam(),
    ApiBody({
      type: CreateCategoryDto,
      examples: {
        expense: {
          summary: 'An expense category with an icon',
          value: { type: 'EXPENSE', name: 'Gym', icon: 'fitness_center' },
        },
        income: {
          summary: 'An income category',
          value: { type: 'INCOME', name: 'Freelance work' },
        },
        dari: {
          summary: 'A name in Dari',
          value: { type: 'EXPENSE', name: 'ورزش', icon: 'sports_gymnastics' },
        },
      },
    }),
    ApiResponse({
      status: 201,
      description: 'The new category',
      type: CategoryEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | `type` is missing or unknown; `name` is missing, empty, longer than 60 characters or contains control characters; `icon` is not a lowercase icon name of up to 40 characters; or there are unknown fields. `details` lists the failing fields and rules |',
        '| `BAD_REQUEST` | `familyId` is not a valid UUID |',
      ].join('\n'),
    ),
    forbiddenManage(),
    apiError(
      409,
      [
        '| Code | When |',
        '|---|---|',
        '| `CATEGORY_NAME_TAKEN` | An active category of the same type already has this name (ignoring case). `details.fields` is `["name"]` |',
        `| \`CATEGORY_LIMIT_REACHED\` | The family already has ${MAX_CATEGORIES_PER_TYPE} categories of this type. \`details.limit\` holds the number |`,
      ].join('\n'),
    ),
    apiFamilyNotFound(),
    apiUnauthorized(),
  );

export const ApiUpdateCategory = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'updateFamilyCategory',
      summary: 'Rename, change the icon of, archive or restore a category',
      description: [
        'Changes the fields you send; everything else stays as it is. An empty body changes nothing. **Who can call it:** the owner and admins.',
        '',
        '| Field | Effect |',
        '|---|---|',
        '| `name` | A new name. On a default category it overrides the translated name; its `nameKey` never changes. |',
        '| `name: null` | **Default categories only:** removes the override, so the translated name shows again. A custom category has nothing to fall back to: `400 CATEGORY_NAME_REQUIRED`. |',
        '| `icon` | A Material icon name, or `null` to remove it. |',
        '| `status: "INACTIVE"` | **Archives** the category. It leaves the default list and cannot be chosen for new transactions; existing transactions and reports keep it. Works on default categories too. |',
        '| `status: "ACTIVE"` | Restores an archived category. Its name must still be free. |',
        '',
        `- ${NAME_RULES}`,
        '- The type cannot be changed, and categories are never deleted: archive instead. Archiving an archived category (or restoring an active one) succeeds and changes nothing.',
      ].join('\n'),
    }),
    familyIdParam(),
    categoryIdParam(),
    ApiBody({
      type: UpdateCategoryDto,
      examples: {
        rename: {
          summary: 'Rename (also works on a default category)',
          value: { name: 'Groceries' },
        },
        reset: {
          summary: 'Back to the translated name (default categories only)',
          value: { name: null },
        },
        icon: { summary: 'Change the icon', value: { icon: 'sports_esports' } },
        removeIcon: { summary: 'Remove the icon', value: { icon: null } },
        archive: { summary: 'Archive', value: { status: 'INACTIVE' } },
        restore: { summary: 'Restore', value: { status: 'ACTIVE' } },
      },
    }),
    ApiResponse({
      status: 200,
      description: 'The category after the change',
      type: CategoryEnvelopeDto,
    }),
    apiError(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | A field is invalid, `status` is `null`, or there are unknown fields (`type`, `nameKey` and `sortOrder` cannot be changed). `details` lists the failing fields |',
        '| `CATEGORY_NAME_REQUIRED` | `name: null` was sent for a custom category |',
        '| `BAD_REQUEST` | `familyId` or `categoryId` is not a valid UUID |',
      ].join('\n'),
    ),
    forbiddenManage(),
    categoryNotFoundOr(),
    apiError(
      409,
      '`CATEGORY_NAME_TAKEN`: an active category of the same type already has this name. Also returned when restoring an archived category whose name was taken in the meantime: rename it first.',
    ),
    apiUnauthorized(),
  );
