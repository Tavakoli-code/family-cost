import { ApiResponse } from '@nestjs/swagger';
import { ApiErrorEnvelopeDto } from './api-envelope.dto';

export const apiError = (status: number, description: string) =>
  ApiResponse({ status, description, type: ApiErrorEnvelopeDto });

export const apiUnauthorized = () =>
  apiError(
    401,
    [
      'Missing, invalid or expired access token.',
      '',
      '| Code | Meaning | App action |',
      '|---|---|---|',
      '| `TOKEN_EXPIRED` | The access token is past its lifetime | Refresh the token, retry once |',
      '| `UNAUTHORIZED` | Missing or invalid token, or the account is disabled | Sign the user out |',
    ].join('\n'),
  );

export const apiFamilyNotFound = () =>
  apiError(
    404,
    'The family does not exist or is archived, or the caller is not an active member of it. The API never reveals which. Code `NOT_FOUND`.',
  );
