import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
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
  ValidateNested,
} from 'class-validator';
import { IsValidIanaTimezone } from '../../automations/dto/automation.dto';
import { AutomationFrequency } from '../../automations/interfaces/automation.interface';
import {
  ProjectSummaryResearchScope,
  ProjectSummaryType,
  ScriptLanguage,
} from '../interfaces/project-summary.interface';

export class ProjectSummaryIncludedSectionsDto {
  @ApiProperty({ default: false })
  @IsBoolean()
  overview: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  completedTasks: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  pendingTasks: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  overdueTasks: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  memberProductivity: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  teamActivity: boolean = false;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  taskActivityHistory?: boolean = false;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  commentsAndDiscussions?: boolean = false;
}

export class ProjectSummaryAiConfigDto {
  @ApiProperty({ default: false })
  @IsBoolean()
  enabled: boolean = false;

  @ApiProperty({ default: false })
  @IsBoolean()
  includeExternalResearch: boolean = false;

  @ApiPropertyOptional({
    enum: ['AUTO', 'CODEBASE', 'WEB', 'BOTH'],
    default: 'AUTO',
  })
  @IsOptional()
  @IsIn(['AUTO', 'CODEBASE', 'WEB', 'BOTH'])
  researchScope?: ProjectSummaryResearchScope = 'AUTO';

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1500)
  prompt?: string | null;
}

export class ProjectSummaryScriptConfigDto {
  @ApiProperty({ default: false })
  @IsBoolean()
  enabled: boolean = false;

  @ApiPropertyOptional({ example: 'Sprint Velocity Calculator' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ApiProperty({ enum: ['javascript', 'typescript', 'python'], default: 'javascript' })
  @IsIn(['javascript', 'typescript', 'python'])
  language: ScriptLanguage = 'javascript';

  @ApiPropertyOptional({ default: '' })
  @IsOptional()
  @IsString()
  @MaxLength(12000)
  code?: string;

  @ApiPropertyOptional({ default: {} })
  @IsOptional()
  @IsObject()
  inputConfig?: Record<string, any>;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowExternalApi?: boolean;

  @ApiPropertyOptional({ type: [String], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  allowedDomains?: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  lastTestedAt?: string | null;
}

export class CreateProjectSummaryDto {
  @ApiProperty({ example: 'Weekly Engineering Executive Summary' })
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiProperty()
  @IsUUID()
  workspaceId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @ApiProperty({ enum: ProjectSummaryType })
  @IsEnum(ProjectSummaryType)
  summaryType: ProjectSummaryType;

  @ApiProperty({ type: ProjectSummaryIncludedSectionsDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryIncludedSectionsDto)
  includeSections: ProjectSummaryIncludedSectionsDto =
    new ProjectSummaryIncludedSectionsDto();

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customStartDate must be formatted as YYYY-MM-DD',
  })
  customStartDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'customEndDate must be formatted as YYYY-MM-DD',
  })
  customEndDate?: string | null;

  @ApiProperty({ type: ProjectSummaryAiConfigDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryAiConfigDto)
  aiConfig: ProjectSummaryAiConfigDto = new ProjectSummaryAiConfigDto();

  @ApiProperty({ type: ProjectSummaryScriptConfigDto })
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryScriptConfigDto)
  scriptConfig: ProjectSummaryScriptConfigDto =
    new ProjectSummaryScriptConfigDto();

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({
    enum: AutomationFrequency,
    default: AutomationFrequency.MANUAL,
  })
  @IsOptional()
  @IsEnum(AutomationFrequency)
  frequency?: AutomationFrequency;

  @ApiPropertyOptional({ default: '09:00' })
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'executionTime must be 24-hour HH:mm format',
  })
  executionTime?: string;

  @ApiPropertyOptional({ default: 'UTC' })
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
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string | null;
}

export class UpdateProjectSummaryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  workspaceId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @ApiPropertyOptional({ enum: ProjectSummaryType })
  @IsOptional()
  @IsEnum(ProjectSummaryType)
  summaryType?: ProjectSummaryType;

  @ApiPropertyOptional({ type: ProjectSummaryIncludedSectionsDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryIncludedSectionsDto)
  includeSections?: ProjectSummaryIncludedSectionsDto;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  customStartDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  customEndDate?: string | null;

  @ApiPropertyOptional({ type: ProjectSummaryAiConfigDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryAiConfigDto)
  aiConfig?: ProjectSummaryAiConfigDto;

  @ApiPropertyOptional({ type: ProjectSummaryScriptConfigDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ProjectSummaryScriptConfigDto)
  scriptConfig?: ProjectSummaryScriptConfigDto;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;

  @ApiPropertyOptional({ enum: AutomationFrequency })
  @IsOptional()
  @IsEnum(AutomationFrequency)
  frequency?: AutomationFrequency;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  executionTime?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsValidIanaTimezone()
  timezone?: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek?: number | null;

  @ApiPropertyOptional({ nullable: true })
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

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(90)
  customIntervalDays?: number | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  startDate?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  endDate?: string | null;
}

export class ToggleProjectSummaryDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  isEnabled: boolean;
}

export class TestCustomScriptDto {
  @ApiProperty()
  @IsUUID()
  workspaceId: string;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @IsUUID()
  boardId?: string | null;

  @ApiPropertyOptional({ enum: ProjectSummaryType })
  @IsOptional()
  @IsEnum(ProjectSummaryType)
  summaryType?: ProjectSummaryType;

  @ApiProperty({ enum: ['javascript', 'typescript', 'python'] })
  @IsIn(['javascript', 'typescript', 'python'])
  language: ScriptLanguage;

  @ApiProperty()
  @IsString()
  @MinLength(1)
  @MaxLength(12000)
  code: string;

  @ApiPropertyOptional({ default: {} })
  @IsOptional()
  @IsObject()
  inputConfig?: Record<string, any>;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  allowExternalApi?: boolean;

  @ApiPropertyOptional({ type: [String], default: [] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  allowedDomains?: string[];
}

export class CaptureCodebaseSnapshotDto {
  @ApiProperty()
  @IsUUID()
  workspaceId: string;
}
