import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { GetReportQueryDto } from './get-report-query.dto';

export class CreateReportSnapshotDto extends GetReportQueryDto {
  @ApiPropertyOptional({
    example: 'Sprint 14 Weekly Snapshot',
    description: 'Optional snapshot name',
    maxLength: 150,
  })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MaxLength(150, { message: 'Snapshot name cannot exceed 150 characters' })
  name?: string;
}
