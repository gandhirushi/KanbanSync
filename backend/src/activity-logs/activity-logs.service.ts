import { Injectable, ForbiddenException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ActivityLogEntity } from './entities/activity-log.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { ActivityAction } from '../shared/enums/activity-action.enum';

@Injectable()
export class ActivityLogsService {
  constructor(
    @InjectRepository(ActivityLogEntity)
    private readonly activityRepo: Repository<ActivityLogEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly wsMemberRepo: Repository<WorkspaceMemberEntity>,
  ) {}

  async create(data: {
    workspaceId?: string;
    boardId?: string;
    taskId?: string;
    userId: string;
    action: ActivityAction;
    metadata?: Record<string, any>;
  }): Promise<ActivityLogEntity> {
    const log = this.activityRepo.create({
      workspaceId: data.workspaceId || null,
      boardId: data.boardId || null,
      taskId: data.taskId || null,
      userId: data.userId,
      action: data.action,
      metadata: data.metadata || null,
    });
    return this.activityRepo.save(log);
  }

  async findByBoardId(boardId: string, userId: string, limit = 50): Promise<ActivityLogEntity[]> {
    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      return [];
    }

    const wsMember = await this.wsMemberRepo.findOne({
      where: { workspaceId: board.workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('Access denied to board activity logs');
    }

    return this.activityRepo.find({
      where: { boardId },
      relations: ['user', 'task'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findByWorkspaceId(workspaceId: string, userId: string, limit = 50): Promise<ActivityLogEntity[]> {
    const wsMember = await this.wsMemberRepo.findOne({
      where: { workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('Access denied to workspace activity logs');
    }

    return this.activityRepo.find({
      where: { workspaceId },
      relations: ['user', 'board', 'task'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }
}
