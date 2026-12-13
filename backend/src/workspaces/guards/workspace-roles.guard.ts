import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { WORKSPACE_ROLES_KEY } from '../../common/decorators/workspace-roles.decorator';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { WorkspaceMemberEntity } from '../entities/workspace-member.entity';
import { WorkspaceEntity } from '../entities/workspace.entity';

@Injectable()
export class WorkspaceRolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<WorkspaceRole[]>(
      WORKSPACE_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user;

    if (!user || !user.id) {
      throw new ForbiddenException('User is not authenticated');
    }

    // Identify workspace from params, query, or body
    const rawId =
      request.params?.id ||
      request.params?.workspaceId ||
      request.body?.workspaceId ||
      request.query?.workspaceId;

    if (!rawId) {
      return true;
    }

    let workspaceId = rawId;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      rawId,
    );

    if (!isUuid) {
      const ws = await this.workspaceRepo.findOne({ where: { slug: rawId } });
      if (!ws) {
        throw new NotFoundException(`Workspace "${rawId}" not found`);
      }
      workspaceId = ws.id;
    }

    const member = await this.memberRepo.findOne({
      where: { workspaceId, userId: user.id },
    });

    if (!member) {
      throw new ForbiddenException('You do not have access to this workspace');
    }

    if (!requiredRoles.includes(member.role)) {
      throw new ForbiddenException(
        `Insufficient permissions. Requires one of: [${requiredRoles.join(', ')}]`,
      );
    }

    // Attach to request for downstream handler use
    request.workspaceMember = member;
    request.workspaceId = workspaceId;

    return true;
  }
}
