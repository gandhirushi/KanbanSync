import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, In } from 'typeorm';
import { TaskEntity } from './entities/task.entity';
import { TaskAssigneeEntity } from './entities/task-assignee.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { hydrateCommentMentions } from '../comments/utils/comment-mentions.util';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { NotificationType } from '../shared/enums/notification-type.enum';
import { NotificationsService } from '../notifications/notifications.service';
import { BoardGateway } from '../websocket/board.gateway';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { MoveTaskDto } from './dto/move-task.dto';
import {
  calculateNewPosition,
  rebalancePositions,
  FRACTIONAL_INDEX_SPACING,
} from '../common/utils/fractional-index.util';
import { isCompletedColumnTitle } from '../common/utils/column-status.util';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(TaskAssigneeEntity)
    private readonly assigneeRepo: Repository<TaskAssigneeEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(WorkspaceEntity)
    private readonly workspaceRepo: Repository<WorkspaceEntity>,
    @InjectRepository(UserEntity)
    private readonly userRepo: Repository<UserEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly workspaceMemberRepo: Repository<WorkspaceMemberEntity>,
    @InjectRepository(ActivityLogEntity)
    private readonly activityLogRepo: Repository<ActivityLogEntity>,
    private readonly dataSource: DataSource,
    private readonly boardGateway: BoardGateway,
    private readonly notificationsService: NotificationsService,
  ) {}

  async create(userId: string, dto: CreateTaskDto): Promise<TaskEntity> {
    const board = await this.assertBoardAccess(dto.boardId, userId);

    const uniqueAssigneeIds = Array.from(new Set(dto.assigneeIds || []));
    if (uniqueAssigneeIds.length > 0) {
      await this.validateWorkspaceAssignees(board.workspaceId, uniqueAssigneeIds);
    }

    const column = await this.columnRepo.findOne({
      where: { id: dto.columnId, boardId: dto.boardId },
    });
    if (!column) {
      throw new NotFoundException('Column not found in specified board');
    }

    // Determine bottom position
    const lastTask = await this.taskRepo.findOne({
      where: { columnId: dto.columnId },
      order: { position: 'DESC' },
    });
    const position = lastTask ? lastTask.position + FRACTIONAL_INDEX_SPACING : FRACTIONAL_INDEX_SPACING;

    const savedTask = await this.dataSource.transaction(async (manager) => {
      const task = manager.create(TaskEntity, {
        boardId: dto.boardId,
        columnId: dto.columnId,
        title: dto.title,
        description: dto.description || null,
        priority: dto.priority,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        completedAt: isCompletedColumnTitle(column.title) ? new Date() : null,
        createdBy: userId,
        updatedBy: userId,
        position,
      });
      const saved = await manager.save(TaskEntity, task);

      // Save assignees
      if (uniqueAssigneeIds.length > 0) {
        const assignees = uniqueAssigneeIds.map((uId) =>
          manager.create(TaskAssigneeEntity, { taskId: saved.id, userId: uId }),
        );
        await manager.save(TaskAssigneeEntity, assignees);
      }

      // Log activity
      await manager.save(
        ActivityLogEntity,
        manager.create(ActivityLogEntity, {
          boardId: dto.boardId,
          taskId: saved.id,
          userId,
          action: ActivityAction.TASK_CREATED,
          metadata: { title: saved.title, columnTitle: column.title },
        }),
      );

      return saved;
    });

    const fullTask = await this.findById(savedTask.id, userId);

    // Dispatch assignment notifications to newly assigned users (excluding creator)
    if (uniqueAssigneeIds.length > 0) {
      await this.notifyAssignedMembers(userId, savedTask, board, uniqueAssigneeIds);
    }

    this.boardGateway.broadcastTaskCreated(dto.boardId, fullTask);
    return fullTask;
  }

  async findById(taskId: string, userId: string): Promise<TaskEntity> {
    const task = await this.taskRepo.findOne({
      where: { id: taskId },
      relations: [
        'board',
        'column',
        'creator',
        'assignees',
        'assignees.user',
        'comments',
        'comments.author',
      ],
      order: {
        comments: {
          createdAt: 'ASC',
        },
      },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }
    await this.assertBoardAccess(task.boardId, userId);

    if (task.comments && task.comments.length > 0) {
      await hydrateCommentMentions(task.comments, this.userRepo);
    }

    return task;
  }

  async update(taskId: string, userId: string, dto: UpdateTaskDto): Promise<TaskEntity> {
    const task = await this.taskRepo.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const board = await this.assertBoardAccess(task.boardId, userId);

    // Optimistic Concurrency Control (OCC) check
    if (dto.version !== undefined && dto.version !== null && task.version !== dto.version) {
      throw new ConflictException(
        'This task was updated by another user. Please refresh and review latest changes.',
      );
    }

    if (dto.title !== undefined) task.title = dto.title;
    if (dto.description !== undefined) task.description = dto.description;
    if (dto.priority !== undefined) task.priority = dto.priority;
    if (dto.dueDate !== undefined) task.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (dto.isArchived !== undefined) task.isArchived = dto.isArchived;

    const previousColumnId = task.columnId;
    if (dto.columnId && dto.columnId !== task.columnId) {
      const targetCol = await this.columnRepo.findOne({
        where: { id: dto.columnId, boardId: task.boardId },
      });
      if (!targetCol) throw new NotFoundException('Target column not found');

      const lastTaskInTarget = await this.taskRepo.findOne({
        where: { columnId: dto.columnId },
        order: { position: 'DESC' },
      });
      task.columnId = dto.columnId;
      task.position = lastTaskInTarget
        ? lastTaskInTarget.position + FRACTIONAL_INDEX_SPACING
        : FRACTIONAL_INDEX_SPACING;
      task.completedAt = isCompletedColumnTitle(targetCol.title)
        ? task.completedAt ?? new Date()
        : null;
    }

    await this.taskRepo.save(task);

    if (dto.columnId && dto.columnId !== previousColumnId) {
      await this.activityLogRepo.save(
        this.activityLogRepo.create({
          boardId: task.boardId,
          taskId: task.id,
          userId,
          action: ActivityAction.TASK_MOVED,
          metadata: {
            sourceColumnId: previousColumnId,
            targetColumnId: dto.columnId,
            newPosition: task.position,
          },
        }),
      );
    }

    let newlyAssignedIds: string[] = [];

    // Update assignees if provided
    if (dto.assigneeIds !== undefined) {
      const uniqueTargetIds = Array.from(new Set(dto.assigneeIds));
      if (uniqueTargetIds.length > 0) {
        await this.validateWorkspaceAssignees(board.workspaceId, uniqueTargetIds);
      }

      // Selective diff to preserve original assignedAt timestamps and determine newly assigned users
      const currentAssignees = await this.assigneeRepo.find({ where: { taskId } });
      const currentUserIdSet = new Set(currentAssignees.map((a) => a.userId));
      const targetUserIdSet = new Set(uniqueTargetIds);

      const toRemove = currentAssignees
        .filter((a) => !targetUserIdSet.has(a.userId))
        .map((a) => a.userId);
      const toAdd = uniqueTargetIds.filter((uid) => !currentUserIdSet.has(uid));

      if (toRemove.length > 0) {
        await this.assigneeRepo.delete({ taskId, userId: In(toRemove) });
      }

      if (toAdd.length > 0) {
        const newAssignees = toAdd.map((uId) =>
          this.assigneeRepo.create({ taskId, userId: uId }),
        );
        await this.assigneeRepo.save(newAssignees);
      }

      newlyAssignedIds = toAdd;

      if (toAdd.length > 0 || toRemove.length > 0) {
        await this.activityLogRepo.save(
          this.activityLogRepo.create({
            boardId: task.boardId,
            taskId: task.id,
            userId,
            action: ActivityAction.TASK_ASSIGNED,
            metadata: {
              addedUserIds: toAdd,
              removedUserIds: toRemove,
              totalAssignees: uniqueTargetIds.length,
            },
          }),
        );
      }
    }

    const updated = await this.findById(taskId, userId);

    // Notify newly assigned members (excluding actor)
    if (newlyAssignedIds.length > 0) {
      await this.notifyAssignedMembers(userId, task, board, newlyAssignedIds);
    }

    this.boardGateway.broadcastTaskUpdated(task.boardId, updated);
    return updated;
  }

  async move(taskId: string, userId: string, dto: MoveTaskDto): Promise<TaskEntity> {
    const { resultTask, boardId, broadcastPayload } = await this.dataSource.transaction(
      async (manager) => {
        const task = await manager.findOne(TaskEntity, {
          where: { id: taskId },
        });
        if (!task) {
          throw new NotFoundException('Task not found');
        }

        await this.assertBoardAccess(task.boardId, userId);

        // OCC check
        if (
          dto.expectedVersion !== undefined &&
          dto.expectedVersion !== null &&
          task.version !== dto.expectedVersion
        ) {
          throw new ConflictException(
            'This task was moved by another user concurrently. Syncing latest state.',
          );
        }

        const sourceColumnId = task.columnId;
        const targetColumn = await manager.findOne(ColumnEntity, {
          where: { id: dto.targetColumnId, boardId: task.boardId },
        });
        if (!targetColumn) {
          throw new NotFoundException('Target column not found on this board');
        }

        const { position: newPos, needsRebalance } = calculateNewPosition(
          dto.prevPosition,
          dto.nextPosition,
        );

        task.columnId = dto.targetColumnId;
        task.position = newPos;
        task.completedAt = isCompletedColumnTitle(targetColumn.title)
          ? task.completedAt ?? new Date()
          : null;

        const saved = await manager.save(TaskEntity, task);

        if (needsRebalance) {
          const columnTasks = await manager.find(TaskEntity, {
            where: { columnId: dto.targetColumnId },
            order: { position: 'ASC' },
          });
          const rebalanced = rebalancePositions(columnTasks);
          if (rebalanced.length > 0) {
            await Promise.all(
              rebalanced.map((item) =>
                manager.update(TaskEntity, item.id, { position: item.position }),
              ),
            );
          }
        }

        // Record activity log
        await manager.save(
          ActivityLogEntity,
          manager.create(ActivityLogEntity, {
            boardId: task.boardId,
            taskId: task.id,
            userId,
            action: ActivityAction.TASK_MOVED,
            metadata: {
              sourceColumnId,
              targetColumnId: dto.targetColumnId,
              newPosition: newPos,
            },
          }),
        );

        const loaded = (await manager.findOne(TaskEntity, {
          where: { id: saved.id },
          relations: ['assignees', 'assignees.user', 'creator'],
        }))!;

        return {
          resultTask: loaded,
          boardId: task.boardId,
          broadcastPayload: {
            taskId: saved.id,
            sourceColumnId,
            targetColumnId: dto.targetColumnId,
            position: newPos,
            version: saved.version,
            task: loaded,
          },
        };
      },
    );

    // Broadcast only after the database transaction has successfully committed
    this.boardGateway.broadcastTaskMoved(boardId, broadcastPayload);

    return resultTask;
  }

  async delete(taskId: string, userId: string): Promise<void> {
    const task = await this.taskRepo.findOne({ where: { id: taskId } });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    await this.assertBoardAccess(task.boardId, userId);

    await this.taskRepo.remove(task);
    this.boardGateway.broadcastTaskDeleted(task.boardId, {
      taskId: task.id,
      columnId: task.columnId,
    });
  }

  private async assertBoardAccess(boardId: string, userId: string): Promise<BoardEntity> {
    const board = await this.boardRepo.findOne({ where: { id: boardId } });
    if (!board) {
      throw new NotFoundException('Board not found');
    }

    const wsMember = await this.workspaceMemberRepo.findOne({
      where: { workspaceId: board.workspaceId, userId },
    });
    if (!wsMember) {
      throw new ForbiddenException('Access denied to board');
    }

    return board;
  }

  private async validateWorkspaceAssignees(
    workspaceId: string,
    assigneeIds: string[],
  ): Promise<void> {
    if (!assigneeIds || assigneeIds.length === 0) return;

    const uniqueIds = Array.from(new Set(assigneeIds));
    const validMembers = await this.workspaceMemberRepo.find({
      where: {
        workspaceId,
        userId: In(uniqueIds),
      },
      select: ['userId'],
    });

    const validUserIds = new Set(validMembers.map((m) => m.userId));
    const invalidIds = uniqueIds.filter((id) => !validUserIds.has(id));

    if (invalidIds.length > 0) {
      throw new BadRequestException(
        'One or more assignees do not belong to this workspace',
      );
    }
  }

  private async notifyAssignedMembers(
    actorId: string,
    task: TaskEntity,
    board: BoardEntity,
    newlyAssignedUserIds: string[],
  ): Promise<void> {
    if (!newlyAssignedUserIds || newlyAssignedUserIds.length === 0) return;

    const actor = await this.userRepo.findOne({ where: { id: actorId } });
    const actorName = actor?.name || 'A teammate';

    const workspace = await this.workspaceRepo.findOne({
      where: { id: board.workspaceId },
    });
    const workspaceName = workspace?.name || 'the workspace';
    const taskLink = `/boards/${board.id}?taskId=${task.id}`;

    for (const targetUserId of newlyAssignedUserIds) {
      // Never notify the actor if they assigned themselves
      if (targetUserId === actorId) continue;

      try {
        const notification = await this.notificationsService.create({
          userId: targetUserId,
          actorId,
          type: NotificationType.TASK_ASSIGNED,
          title: `You were assigned to "${task.title}"`,
          message: `${actorName} assigned you to this task in "${workspaceName}"`,
          link: taskLink,
          metadata: {
            taskId: task.id,
            taskTitle: task.title,
            boardId: board.id,
            workspaceId: board.workspaceId,
          },
        });

        // Broadcast real-time targeted notification via WebSocket
        this.boardGateway.broadcastNotification(targetUserId, notification);
      } catch (err: any) {
        this.logger.error(
          `Failed to send TASK_ASSIGNED notification to user ${targetUserId}: ${err.message}`,
        );
      }
    }
  }
}
