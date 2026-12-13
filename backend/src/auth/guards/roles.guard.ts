import { Injectable, CanActivate, ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { BoardRole } from '../../shared/enums/board-role.enum';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<(WorkspaceRole | BoardRole)[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user, workspaceMember, boardMember } = context.switchToHttp().getRequest();

    if (!user) {
      throw new ForbiddenException('User is not authenticated');
    }

    // Check workspace role if present
    if (workspaceMember && requiredRoles.includes(workspaceMember.role)) {
      return true;
    }

    // Check board role if present
    if (boardMember && requiredRoles.includes(boardMember.role)) {
      return true;
    }

    throw new ForbiddenException('You do not have permission to perform this action');
  }
}
