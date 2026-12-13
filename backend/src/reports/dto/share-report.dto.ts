import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';

export class ShareReportDto {
  @ApiProperty({
    enum: ReportPeriodType,
    default: ReportPeriodType.WEEKLY,
  })
  @IsEnum(ReportPeriodType)
  period: ReportPeriodType = ReportPeriodType.WEEKLY;

  @ApiPropertyOptional({
    description: 'Optional board UUID to scope the shared report',
  })
  @IsOptional()
  @IsUUID()
  boardId?: string;

  @ApiPropertyOptional({ example: '2026-11-25' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'referenceDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  referenceDate?: string;

  @ApiPropertyOptional({ example: '2026-11-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'startDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-11-25' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}(T.*)?$/, {
    message: 'endDate must be a valid YYYY-MM-DD or ISO-8601 date string',
  })
  endDate?: string;

  @ApiProperty({
    type: [String],
    example: ['lead@company.com', 'pm@company.com'],
    description: 'Unique list of recipient email addresses (max 25)',
  })
  @IsArray()
  @ArrayNotEmpty({ message: 'At least one recipient email is required' })
  @ArrayMaxSize(25, { message: 'Cannot send to more than 25 recipients at once' })
  @Transform(({ value }) =>
    Array.isArray(value)
      ? Array.from(
          new Set(
            value
              .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v))
              .filter(Boolean),
          ),
        )
      : value,
  )
  @IsEmail({}, { each: true, message: 'All recipients must be valid email addresses' })
  recipients: string[];

  @ApiProperty({
    example: 'Acme Engineering — Weekly Kanban Report (Nov 23 – Nov 29, 2026)',
  })
  @IsString()
  @MinLength(3, { message: 'Subject must be at least 3 characters' })
  @MaxLength(180, { message: 'Subject cannot exceed 180 characters' })
  subject: string;

  @ApiPropertyOptional({
    example: 'Hi team, here is our sprint progress summary for this week.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1500, { message: 'Custom message cannot exceed 1500 characters' })
  customMessage?: string;
}
