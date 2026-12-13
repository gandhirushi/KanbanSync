import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';

export class GetReportQueryDto {
  @ApiProperty({
    enum: ReportPeriodType,
    default: ReportPeriodType.WEEKLY,
    description: 'Report period type',
  })
  @IsEnum(ReportPeriodType)
  period: ReportPeriodType = ReportPeriodType.WEEKLY;

  @ApiPropertyOptional({
    example: 'b2b4a7d2-8a7c-4f2f-9e3c-1234567890ab',
    description: 'Optional board UUID to scope the report to a single board',
  })
  @IsOptional()
  @IsUUID()
  boardId?: string;

  @ApiPropertyOptional({
    example: '2026-11-25',
    description: 'Reference date (YYYY-MM-DD or ISO-8601) within the desired period',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'referenceDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  referenceDate?: string;

  @ApiPropertyOptional({
    example: '2026-11-01',
    description: 'Start date for CUSTOM report period',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'startDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  startDate?: string;

  @ApiPropertyOptional({
    example: '2026-11-25',
    description: 'End date for CUSTOM report period',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'endDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  endDate?: string;
}
