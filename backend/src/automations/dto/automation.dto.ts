import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
  ValidateNested,
  ValidationOptions,
} from 'class-validator';
import { ReportPeriodType } from '../../shared/enums/report-period-type.enum';
import {
  AutomationActionType,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from '../interfaces/automation.interface';

export function IsValidIanaTimezone(validationOptions?: ValidationOptions) {
  return ValidateBy(
    {
      name: 'isValidIanaTimezone',
      validator: {
        validate(value: unknown): boolean {
          if (typeof value !== 'string' || !value.trim()) {
            return false;
          }
          try {
            new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).format(
              new Date(),
            );
            return true;
          } catch {
            return false;
          }
        },
        defaultMessage(): string {
          return 'timezone must be a valid IANA timezone identifier (e.g. "UTC", "Asia/Kolkata")';
        },
      },
    },
    validationOptions,
  );
}

function normalizeEmailArray(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return Array.from(
    new Set(
      value
        .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v))
        .filter(Boolean),
    ),
  );
}

export class AutomationReportSectionsDto {
  @ApiProperty({ default: true })
  @IsBoolean()
  completedTasks: boolean = true;

  @ApiProperty({ default: true })
  @IsBoolean()
  pendingTasks: boolean = true;

  @ApiProperty({ default: true })
  @IsBoolean()
  overdueTasks: boolean = true;

  @ApiProperty({ default: true })
  @IsBoolean()
  memberProductivity: boolean = true;
}

export class AutomationAnalyzedScriptMetaDto {
  @ApiProperty({ example: 'Mapped script & description to sandboxed action.' })
  @IsString()
  @MaxLength(600)
  summary: string;

  @ApiProperty({ example: 'a1b2c3d4e5f6' })
  @IsString()
  @MaxLength(128)
  originalSnippetHash: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(8000)
  originalScript?: string | null;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(15)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  mappedOperations: string[];
}

export class AutomationActionConfigDto {
  @ApiProperty({ enum: ReportPeriodType, default: ReportPeriodType.DAILY })
  @IsEnum(ReportPeriodType)
  reportPeriod: ReportPeriodType = ReportPeriodType.DAILY;

  @ApiProperty({ type: AutomationReportSectionsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationReportSectionsDto)
  includeSections: AutomationReportSectionsDto = new AutomationReportSectionsDto();

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  attachPdf?: boolean;

  @ApiProperty({ example: 'Daily Project Progress Report' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  emailSubject: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  customBodyIntro?: string | null;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customReportStartDate must be YYYY-MM-DD',
  })
  customReportStartDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-07' })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customReportEndDate must be YYYY-MM-DD',
  })
  customReportEndDate?: string | null;

  @ApiPropertyOptional({ type: AutomationAnalyzedScriptMetaDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationAnalyzedScriptMetaDto)
  analyzedScript?: AutomationAnalyzedScriptMetaDto | null;
}

export class UpdateAutomationActionConfigDto {
  @ApiPropertyOptional({ enum: ReportPeriodType })
  @IsOptional()
  @IsEnum(ReportPeriodType)
  reportPeriod?: ReportPeriodType;

  @ApiPropertyOptional({ type: AutomationReportSectionsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationReportSectionsDto)
  includeSections?: AutomationReportSectionsDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  attachPdf?: boolean;

  @ApiPropertyOptional({ example: 'Daily Project Progress Report' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  emailSubject?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  customBodyIntro?: string | null;

  @ApiPropertyOptional({ example: '2026-12-01', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customReportStartDate must be YYYY-MM-DD',
  })
  customReportStartDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-07', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customReportEndDate must be YYYY-MM-DD',
  })
  customReportEndDate?: string | null;

  @ApiPropertyOptional({ type: AutomationAnalyzedScriptMetaDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationAnalyzedScriptMetaDto)
  analyzedScript?: AutomationAnalyzedScriptMetaDto | null;
}

export class CreateAutomationDto {
  @ApiProperty({ example: 'Daily Project Progress Report' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(120)
  name: string;

  @ApiPropertyOptional({ example: 'Send daily workspace progress reports' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty({ example: 'a1b2c3d4-0000-0000-0000-000000000001' })
  @IsUUID()
  workspaceId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  conversationId?: string | null;

  @ApiPropertyOptional({
    enum: AutomationSourceMode,
    default: AutomationSourceMode.NATURAL_LANGUAGE,
  })
  @IsOptional()
  @IsEnum(AutomationSourceMode)
  sourceMode?: AutomationSourceMode;

  @ApiProperty({
    enum: AutomationActionType,
    default: AutomationActionType.SEND_PROJECT_REPORT,
  })
  @IsEnum(AutomationActionType)
  actionType: AutomationActionType = AutomationActionType.SEND_PROJECT_REPORT;

  @ApiProperty({ type: AutomationActionConfigDto })
  @IsObject()
  @ValidateNested()
  @Type(() => AutomationActionConfigDto)
  actionConfig: AutomationActionConfigDto;

  @ApiPropertyOptional({
    enum: AutomationTriggerType,
    default: AutomationTriggerType.SCHEDULED,
  })
  @IsOptional()
  @IsEnum(AutomationTriggerType)
  triggerType?: AutomationTriggerType;

  @ApiProperty({ enum: AutomationFrequency, default: AutomationFrequency.DAILY })
  @IsEnum(AutomationFrequency)
  frequency: AutomationFrequency = AutomationFrequency.DAILY;

  @ApiProperty({ example: '09:00' })
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'executionTime must be 24-hour HH:mm format',
  })
  executionTime: string;

  @ApiProperty({ example: 'Asia/Kolkata' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsValidIanaTimezone()
  timezone: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 6, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 31, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number | null;

  @ApiPropertyOptional({ type: [Number], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  customDaysOfWeek?: number[] | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 90, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  customIntervalDays?: number | null;

  @ApiPropertyOptional({ example: '2026-12-03', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate must be formatted as YYYY-MM-DD',
  })
  startDate?: string | null;

  @ApiPropertyOptional({ example: '2026-12-31', nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate must be formatted as YYYY-MM-DD',
  })
  endDate?: string | null;

  @ApiProperty({ type: [String], example: ['manager@gmail.com'] })
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one recipient email is required' })
  @ArrayMaxSize(20)
  @Transform(({ value }) => normalizeEmailArray(value))
  @IsEmail({}, { each: true, message: 'Each recipient must be a valid email' })
  recipients: string[];

  @ApiPropertyOptional({ type: [String], example: ['teamlead@gmail.com'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Transform(({ value }) => normalizeEmailArray(value))
  @IsEmail({}, { each: true, message: 'Each CC entry must be a valid email' })
  ccEmails?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class UpdateAutomationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @ApiPropertyOptional({ enum: AutomationSourceMode })
  @IsOptional()
  @IsEnum(AutomationSourceMode)
  sourceMode?: AutomationSourceMode;

  @ApiPropertyOptional({ enum: AutomationActionType })
  @IsOptional()
  @IsEnum(AutomationActionType)
  actionType?: AutomationActionType;

  @ApiPropertyOptional({ type: UpdateAutomationActionConfigDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => UpdateAutomationActionConfigDto)
  actionConfig?: UpdateAutomationActionConfigDto;

  @ApiPropertyOptional({ enum: AutomationTriggerType })
  @IsOptional()
  @IsEnum(AutomationTriggerType)
  triggerType?: AutomationTriggerType;

  @ApiPropertyOptional({ enum: AutomationFrequency })
  @IsOptional()
  @IsEnum(AutomationFrequency)
  frequency?: AutomationFrequency;

  @ApiPropertyOptional({ example: '09:00' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'executionTime must be 24-hour HH:mm format',
  })
  executionTime?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata' })
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsValidIanaTimezone()
  timezone?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 6, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 31, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number | null;

  @ApiPropertyOptional({ type: [Number], nullable: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(7)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(6, { each: true })
  customDaysOfWeek?: number[] | null;

  @ApiPropertyOptional({ minimum: 1, maximum: 90, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  customIntervalDays?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'startDate must be formatted as YYYY-MM-DD',
  })
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'endDate must be formatted as YYYY-MM-DD',
  })
  endDate?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @Transform(({ value }) => normalizeEmailArray(value))
  @IsEmail({}, { each: true })
  recipients?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @Transform(({ value }) => normalizeEmailArray(value))
  @IsEmail({}, { each: true })
  ccEmails?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class ToggleAutomationDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isEnabled: boolean;
}
