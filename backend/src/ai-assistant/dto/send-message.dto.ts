import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class SendMessageDto {
  @ApiProperty({ example: 'Which tasks are overdue in this workspace?' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(8000)
  message: string;

  @ApiPropertyOptional({
    example: 'b2b4a7d2-8a7c-4f2f-9e3c-1234567890ab',
    nullable: true,
    description: 'Optional workspace UUID override for this conversation',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  workspaceId?: string | null;
}
