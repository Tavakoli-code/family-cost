import { applyDecorators } from '@nestjs/common';
import {
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
} from '@nestjs/swagger';
import {
  ApiErrorEnvelopeDto,
  ApiMetaDto,
  ApiSuccessEnvelopeDto,
} from '../../../common/swagger/api-envelope.dto';
import { ChangeMemberRoleDto } from '../dto/change-member-role.dto';
import { MemberResponseDto } from '../dto/member-response.dto';

// ---------- response envelopes ----------

export class MemberListEnvelopeDto {
  @ApiProperty({ type: [MemberResponseDto] })
  data: MemberResponseDto[];

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}

export class MemberEnvelopeDto {
  @ApiProperty({ type: MemberResponseDto })
  data: MemberResponseDto;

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

const memberIdParam = () =>
  ApiParam({
    name: 'memberId',
    description:
      'Id of the **membership**: the `id` of a member returned by `GET /families/{familyId}/members`. It is not the user id.',
    schema: { type: 'string', format: 'uuid' },
  });

const error = (status: number, description: string) =>
  ApiResponse({ status, description, type: ApiErrorEnvelopeDto });

/** Errors every family-scoped route can return. */
const commonErrors = () =>
  applyDecorators(
    error(
      401,
      [
        'Missing, invalid or expired access token.',
        '',
        '| Code | Meaning | App action |',
        '|---|---|---|',
        '| `TOKEN_EXPIRED` | The access token is past its lifetime | Refresh the token, retry once |',
        '| `UNAUTHORIZED` | Missing or invalid token, or the account is disabled | Sign the user out |',
      ].join('\n'),
    ),
    error(
      404,
      'The family does not exist or is archived, or the caller is not an active member of it. The API never reveals which. Code `NOT_FOUND`.',
    ),
  );

// ---------- operations ----------

export const ApiListMembers = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'listFamilyMembers',
      summary: 'List the active members of a family',
      description: [
        'Returns everyone who is currently an active member, with their role.',
        '',
        '- **Who can call it:** every member of the family (owner, admin, member, viewer).',
        '- **Order:** owner, admins, members, viewers; within a role by join date (oldest first).',
        '- **`isMe`** is `true` for the signed-in user, so the app can show "You".',
        '- Removed members and members who left are not listed. Email addresses are never included.',
        '- The list is not paginated: a family has few members.',
      ].join('\n'),
    }),
    familyIdParam(),
    ApiResponse({
      status: 200,
      description: 'The active members',
      type: MemberListEnvelopeDto,
    }),
    error(400, 'The `familyId` is not a valid UUID (code `BAD_REQUEST`).'),
    commonErrors(),
  );

export const ApiChangeMemberRole = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'changeFamilyMemberRole',
      summary: "Change a member's role",
      description: [
        'Sets the role of another member. **Only the owner can call it.**',
        '',
        '| Role | Can do |',
        '|---|---|',
        "| `ADMIN` | Everything a member can, plus edit anyone's transactions, manage wallets and categories, invite and remove members |",
        '| `MEMBER` | Add transactions and edit or delete their own |',
        '| `VIEWER` | Read only |',
        '',
        'Rules:',
        '- `OWNER` can never be assigned (ownership transfer is not part of V1).',
        "- The owner's own role cannot be changed.",
        '- Sending the role the member already has succeeds and changes nothing.',
        "- The change takes effect on the member's next request.",
      ].join('\n'),
    }),
    familyIdParam(),
    memberIdParam(),
    ApiBody({
      type: ChangeMemberRoleDto,
      examples: {
        promote: { summary: 'Make an admin', value: { role: 'ADMIN' } },
        demote: { summary: 'Make a regular member', value: { role: 'MEMBER' } },
        readOnly: { summary: 'Make read-only', value: { role: 'VIEWER' } },
      },
    }),
    ApiResponse({
      status: 200,
      description: 'The member with the new role',
      type: MemberEnvelopeDto,
    }),
    error(
      400,
      [
        'Invalid input.',
        '',
        '| Code | When |',
        '|---|---|',
        '| `VALIDATION_FAILED` | `role` is missing, unknown or `OWNER`. `details` lists the failing field and rule (`isIn`) |',
        '| `BAD_REQUEST` | `familyId` or `memberId` is not a valid UUID |',
      ].join('\n'),
    ),
    error(
      403,
      [
        '| Code | When |',
        '|---|---|',
        '| `FORBIDDEN` | The caller is not the owner |',
        "| `OWNER_PROTECTED` | The target is the owner (the owner's role cannot be changed) |",
      ].join('\n'),
    ),
    error(
      404,
      [
        '| Code | When |',
        '|---|---|',
        '| `MEMBER_NOT_FOUND` | No active member with this id in this family |',
        '| `NOT_FOUND` | The family does not exist, or the caller is not a member of it |',
      ].join('\n'),
    ),
    error(
      409,
      '`MEMBER_CHANGED`: the member was changed by someone else while this request ran. Refresh the list and retry.',
    ),
    error(
      401,
      'Missing, invalid or expired access token. `TOKEN_EXPIRED` means refresh and retry; `UNAUTHORIZED` means sign out.',
    ),
  );

export const ApiRemoveMember = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'removeFamilyMember',
      summary: 'Remove a member from the family',
      description: [
        'Removes another member. The person loses access to the family immediately; their past transactions stay and remain attributed to them. They can rejoin later with a new invitation.',
        '',
        '| Caller | Can remove |',
        '|---|---|',
        '| Owner | admins, members, viewers |',
        '| Admin | members, viewers (**not** other admins) |',
        '| Member, viewer | nobody |',
        '',
        'The owner can never be removed, and nobody can remove themselves: use `POST /families/{familyId}/members/leave` for that.',
      ].join('\n'),
    }),
    familyIdParam(),
    memberIdParam(),
    ApiResponse({
      status: 200,
      description: 'The member was removed',
      type: ApiSuccessEnvelopeDto,
    }),
    error(
      400,
      [
        '| Code | When |',
        '|---|---|',
        '| `SELF_REMOVAL_NOT_ALLOWED` | The caller tried to remove themselves: use leave |',
        '| `BAD_REQUEST` | `familyId` or `memberId` is not a valid UUID |',
      ].join('\n'),
    ),
    error(
      403,
      [
        '| Code | When |',
        '|---|---|',
        '| `FORBIDDEN` | The caller is a member or viewer |',
        '| `OWNER_PROTECTED` | The target is the owner |',
        '| `ADMIN_REMOVAL_FORBIDDEN` | An admin tried to remove another admin; only the owner can |',
      ].join('\n'),
    ),
    error(
      404,
      [
        '| Code | When |',
        '|---|---|',
        '| `MEMBER_NOT_FOUND` | No active member with this id in this family |',
        '| `NOT_FOUND` | The family does not exist, or the caller is not a member of it |',
      ].join('\n'),
    ),
    error(
      409,
      '`MEMBER_CHANGED`: the member was changed by someone else while this request ran (for example promoted to admin). Refresh and retry.',
    ),
    error(
      401,
      'Missing, invalid or expired access token. `TOKEN_EXPIRED` means refresh and retry; `UNAUTHORIZED` means sign out.',
    ),
  );

export const ApiLeaveFamily = () =>
  applyDecorators(
    ApiOperation({
      operationId: 'leaveFamily',
      summary: 'Leave the family',
      description: [
        'The signed-in user leaves the family. Admins, members and viewers can leave; **the owner cannot** and must delete the family instead.',
        '',
        '- Past transactions stay in the family and remain attributed to the user.',
        '- After leaving, any request to this family returns `404 NOT_FOUND`. The app should drop the family from its list.',
        '- The user can rejoin later with a new invitation.',
      ].join('\n'),
    }),
    familyIdParam(),
    ApiResponse({
      status: 200,
      description: 'The user left the family',
      type: ApiSuccessEnvelopeDto,
    }),
    error(
      409,
      '`OWNER_CANNOT_LEAVE`: the owner cannot leave. Delete the family instead.',
    ),
    error(400, 'The `familyId` is not a valid UUID (code `BAD_REQUEST`).'),
    commonErrors(),
  );
