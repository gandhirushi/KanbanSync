import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class AcceptWorkspaceInvitationDto {
  @ApiProperty({
    description: 'Cryptographic invitation token from the invitation email link',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty({ message: 'Invitation token is required' })
  @MinLength(32, { message: 'Invalid invitation token' })
  @MaxLength(128, { message: 'Invalid invitation token' })
  token: string;
}
