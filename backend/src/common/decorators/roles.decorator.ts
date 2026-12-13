import { SetMetadata } from '@nestjs/common';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { BoardRole } from '../../shared/enums/board-role.enum';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: (WorkspaceRole | BoardRole)[]) => SetMetadata(ROLES_KEY, roles);
