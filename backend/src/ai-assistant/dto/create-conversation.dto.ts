import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class CreateConversationDto {
  @ApiPropertyOptional({
    example: 'b2b4a7d2-8a7c-4f2f-9e3c-1234567890ab',
    nullable: true,
    description: 'Optional workspace UUID to scope project analysis & actions',
  })
  @IsOptional()
  @IsUUID()
  workspaceId?: string | null;

  @ApiPropertyOptional({ example: 'Sprint Planning Assistant' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  title?: string;
}
