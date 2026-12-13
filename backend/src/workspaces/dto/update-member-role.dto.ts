import { IsEnum, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';

export class UpdateMemberRoleDto {
  @ApiProperty({
    enum: WorkspaceRole,
    example: WorkspaceRole.ADMIN,
    description: 'The new role to assign to the workspace member',
  })
  @IsEnum(WorkspaceRole, {
    message: 'Role must be one of: OWNER, ADMIN, MEMBER, VIEWER',
  })
  @IsNotEmpty()
  role: WorkspaceRole;
}
