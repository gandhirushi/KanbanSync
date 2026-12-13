import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class ListReportSnapshotsQueryDto {
  @ApiPropertyOptional({
    example: 'b2b4a7d2-8a7c-4f2f-9e3c-1234567890ab',
    description: 'Optional board UUID to filter snapshots',
  })
  @IsOptional()
  @IsUUID()
  boardId?: string;
}
