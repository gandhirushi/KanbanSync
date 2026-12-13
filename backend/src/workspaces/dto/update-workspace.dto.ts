import { Type } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class WorkspaceRepositoryConfigDto {
  @ApiPropertyOptional({ example: 'd:/Office/kanban' })
  @IsString()
  @MaxLength(500)
  localPath: string;

  @ApiPropertyOptional({ example: 'Kanban Monorepo' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  label?: string | null;

  @ApiPropertyOptional({ example: 'main' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  @Matches(/^[a-zA-Z0-9._/-]*$/, {
    message: 'branch contains invalid characters',
  })
  branch?: string | null;
}

export class VerifyWorkspaceRepositoryDto {
  @ApiPropertyOptional({ example: 'd:/Office/kanban' })
  @IsString()
  @MaxLength(500)
  localPath: string;
}

export class UpdateWorkspaceDto {
  @ApiPropertyOptional({ example: 'Acme Global Engineering' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ example: 'Updated workspace description' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    type: WorkspaceRepositoryConfigDto,
    nullable: true,
    description: 'Local project directory connected to this workspace for AI codebase analysis',
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => WorkspaceRepositoryConfigDto)
  repositoryConfig?: WorkspaceRepositoryConfigDto | null;
}
