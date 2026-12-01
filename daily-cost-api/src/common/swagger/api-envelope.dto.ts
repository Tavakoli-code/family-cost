import { ApiProperty } from '@nestjs/swagger';

export class ApiMetaDto {
  @ApiProperty({
    example: '/api/v1/families/6f1c.../members',
    description: 'Request path without the query string',
  })
  path: string;
}

export class ApiErrorBodyDto {
  @ApiProperty({
    example: 'NOT_FOUND',
    description:
      'Stable machine-readable code. Clients branch on this and show a localized message; they never parse `message`.',
  })
  code: string;

  @ApiProperty({
    example: 'Member not found',
    description: 'English text for developers',
  })
  message: string;

  @ApiProperty({
    type: Object,
    required: false,
    nullable: true,
    description: 'Extra data, for example per-field validation issues',
  })
  details?: unknown;

  @ApiProperty({ example: '/api/v1/families/6f1c.../members/9a2b...' })
  path: string;

  @ApiProperty({
    format: 'uuid',
    description:
      'Also returned in the X-Request-Id header. Quote it when reporting a problem.',
  })
  requestId: string;
}

export class ApiErrorEnvelopeDto {
  @ApiProperty({ type: ApiErrorBodyDto })
  error: ApiErrorBodyDto;
}

export class ApiSuccessDataDto {
  @ApiProperty({ example: true })
  success: boolean;
}

export class ApiSuccessEnvelopeDto {
  @ApiProperty({ type: ApiSuccessDataDto })
  data: ApiSuccessDataDto;

  @ApiProperty({ type: ApiMetaDto })
  meta: ApiMetaDto;
}
