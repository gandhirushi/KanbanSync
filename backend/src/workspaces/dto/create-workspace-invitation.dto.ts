import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';

const INVITABLE_WORKSPACE_ROLES = [
  WorkspaceRole.ADMIN,
  WorkspaceRole.MEMBER,
  WorkspaceRole.VIEWER,
] as const;

export class CreateWorkspaceInvitationDto {
  @ApiProperty({
    example: 'kathan@company.com',
    description: 'Email address of the user to invite',
  })
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail({}, { message: 'Please enter a valid email address' })
  @MaxLength(320)
  email: string;

  @ApiProperty({
    enum: INVITABLE_WORKSPACE_ROLES,
    default: WorkspaceRole.MEMBER,
    description: 'Workspace role assigned upon acceptance (ADMIN, MEMBER, VIEWER)',
  })
  @IsEnum(INVITABLE_WORKSPACE_ROLES, {
    message: 'Role must be one of: ADMIN, MEMBER, VIEWER',
  })
  role: WorkspaceRole;

  @ApiPropertyOptional({
    example: 'Welcome to the KanbanSync Development workspace!',
    maxLength: 500,
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500, { message: 'Personal message cannot exceed 500 characters' })
  personalMessage?: string;
}
