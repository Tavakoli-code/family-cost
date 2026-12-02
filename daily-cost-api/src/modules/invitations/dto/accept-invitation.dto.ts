import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class AcceptInvitationDto {
  @ApiProperty({
    example: 'K7M2QX9P',
    description:
      'The 8 character invitation code. Case does not matter, and spaces or dashes are ignored ' +
      '(`k7m2-qx9p` works). Anything that cannot be a code gets the same `404 INVITATION_NOT_FOUND` as a wrong code.',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code: string;
}