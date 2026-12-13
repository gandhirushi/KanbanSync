import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

export class UpdateConversationDto {
  @ApiPropertyOptional({ example: 'Overdue Task Triage' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;

  @ApiPropertyOptional({
    example: 'b2b4a7d2-8a7c-4f2f-9e3c-1234567890ab',
    nullable: true,
    description: 'Set to null for general mode or a workspace UUID to bind workspace context',
  })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  workspaceId?: string | null;
}
