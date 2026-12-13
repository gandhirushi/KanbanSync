import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { BoardEntity } from '../../boards/entities/board.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { TasksService } from '../../tasks/tasks.service';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { TaskPriority } from '../../shared/enums/task-priority.enum';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import {
  AiExecutionContext,
  AiPendingActionPreview,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';

export interface CreateTaskToolArgs {
  boardId: string;
  columnId: string;
  title: string;
  description?: string;
  priority?: TaskPriority;
  dueDate?: string;
  assigneeIds?: string[];
}

export interface UpdateTaskToolArgs {
  taskId: string;
  title?: string;
  description?: string;
  priority?: TaskPriority;
  dueDate?: string | null;
  columnId?: string;
  assigneeIds?: string[];
  isArchived?: boolean;
}

@Injectable()
export class ProjectActionToolsService {
  constructor(
    @InjectRepository(BoardEntity)
    private readonly boardRepo: Repository<BoardEntity>,
    @InjectRepository(ColumnEntity)
    private readonly columnRepo: Repository<ColumnEntity>,
    @InjectRepository(TaskEntity)
    private readonly taskRepo: Repository<TaskEntity>,
    @InjectRepository(WorkspaceMemberEntity)
    private readonly memberRepo: Repository<WorkspaceMemberEntity>,
    private readonly tasksService: TasksService,
  ) {}

  assertCanMutate(ctx: AiExecutionContext): string {
    if (!ctx.workspaceId) {
      throw new BadRequestException(
        'A workspace must be selected to perform task actions.',
      );
    }
    if (!ctx.workspaceRole || ctx.workspaceRole === WorkspaceRole.VIEWER) {
      throw new ForbiddenException(
        'Your workspace role (VIEWER) is read-only and cannot create or modify tasks.',
      );
    }
    return ctx.workspaceId;
  }

  async buildCreateTaskPreview(
    ctx: AiExecutionContext,
    args: CreateTaskToolArgs,
    executionId: string,
    expiresAt: Date,
  ): Promise<AiPendingActionPreview> {
    const workspaceId = this.assertCanMutate(ctx);

    const board = await this.boardRepo.findOne({
      where: { id: args.boardId, workspaceId, isArchived: false },
    });
    if (!board) {
      throw new NotFoundException(
        'Target board was not found in the active workspace.',
      );
    }

    const column = await this.columnRepo.findOne({
      where: { id: args.columnId, boardId: board.id, isArchived: false },
    });
    if (!column) {
      throw new NotFoundException(
        'Target column was not found in the selected board.',
      );
    }

    const assigneeNames = await this.resolveAssigneeNames(
      workspaceId,
      args.assigneeIds,
    );

    return {
      executionId,
      toolName: 'create_task',
      actionTitle: `Create task "${args.title}"`,
      summary: `Create a new task in board "${board.title}" under column "${column.title}".`,
      workspaceId,
      workspaceName: ctx.workspaceName || undefined,
      details: {
        Board: board.title,
        Column: column.title,
        Title: args.title,
        Priority: args.priority || TaskPriority.MEDIUM,
        'Due Date': args.dueDate || 'None',
        Assignees: assigneeNames.length > 0 ? assigneeNames : ['Unassigned'],
        Description: args.description ? args.description.slice(0, 200) : null,
      },
      status: AiToolExecutionStatus.PENDING_CONFIRMATION,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async buildUpdateTaskPreview(
    ctx: AiExecutionContext,
    args: UpdateTaskToolArgs,
    executionId: string,
    expiresAt: Date,
  ): Promise<AiPendingActionPreview> {
    const workspaceId = this.assertCanMutate(ctx);

    const task = await this.taskRepo.findOne({
      where: { id: args.taskId },
      relations: ['board', 'column'],
    });
    if (!task || !task.board || task.board.workspaceId !== workspaceId) {
      throw new NotFoundException(
        'Task was not found in the active workspace.',
      );
    }

    let targetColumnTitle: string | undefined;
    if (args.columnId) {
      const col = await this.columnRepo.findOne({
        where: { id: args.columnId, boardId: task.boardId, isArchived: false },
      });
      if (!col) {
        throw new NotFoundException(
          'Target column was not found on this task’s board.',
        );
      }
      targetColumnTitle = col.title;
    }

    const assigneeNames =
      args.assigneeIds !== undefined
        ? await this.resolveAssigneeNames(workspaceId, args.assigneeIds)
        : undefined;

    const details: Record<string, string | string[] | null | undefined> = {
      Board: task.board.title,
      'Current Task': task.title,
    };
    if (args.title !== undefined) details['New Title'] = args.title;
    if (targetColumnTitle) details['Move To Column'] = targetColumnTitle;
    if (args.priority !== undefined) details['New Priority'] = args.priority;
    if (args.dueDate !== undefined) {
      details['New Due Date'] = args.dueDate || 'Cleared';
    }
    if (assigneeNames !== undefined) {
      details['New Assignees'] =
        assigneeNames.length > 0 ? assigneeNames : ['Unassigned'];
    }
    if (args.isArchived !== undefined) {
      details['Archived'] = args.isArchived ? 'Yes' : 'No';
    }

    return {
      executionId,
      toolName: 'update_task',
      actionTitle: `Update task "${task.title}"`,
      summary: `Apply requested updates to task "${task.title}" on board "${task.board.title}".`,
      workspaceId,
      workspaceName: ctx.workspaceName || undefined,
      details,
      status: AiToolExecutionStatus.PENDING_CONFIRMATION,
      expiresAt: expiresAt.toISOString(),
    };
  }

  async executeCreateTask(ctx: AiExecutionContext, args: CreateTaskToolArgs) {
    const workspaceId = this.assertCanMutate(ctx);

    const board = await this.boardRepo.findOne({
      where: { id: args.boardId, workspaceId, isArchived: false },
    });
    if (!board) {
      throw new NotFoundException('Target board not found in workspace.');
    }

    const created = await this.tasksService.create(ctx.userId, {
      boardId: args.boardId,
      columnId: args.columnId,
      title: args.title,
      description: args.description,
      priority: args.priority,
      dueDate: args.dueDate,
      assigneeIds: args.assigneeIds,
    });

    return {
      taskId: created.id,
      title: created.title,
      boardId: created.boardId,
      boardTitle: created.board?.title || board.title,
      columnId: created.columnId,
      columnTitle: created.column?.title || null,
      priority: created.priority,
      dueDate: created.dueDate ? created.dueDate.toISOString() : null,
      link: `/boards/${created.boardId}?taskId=${created.id}`,
    };
  }

  async executeUpdateTask(ctx: AiExecutionContext, args: UpdateTaskToolArgs) {
    const workspaceId = this.assertCanMutate(ctx);

    const existing = await this.taskRepo.findOne({
      where: { id: args.taskId },
      relations: ['board'],
    });
    if (!existing || !existing.board || existing.board.workspaceId !== workspaceId) {
      throw new NotFoundException('Task not found in active workspace.');
    }

    const updated = await this.tasksService.update(args.taskId, ctx.userId, {
      title: args.title,
      description: args.description,
      priority: args.priority,
      dueDate: args.dueDate,
      columnId: args.columnId,
      assigneeIds: args.assigneeIds,
      isArchived: args.isArchived,
    });

    return {
      taskId: updated.id,
      title: updated.title,
      boardId: updated.boardId,
      boardTitle: updated.board?.title || existing.board.title,
      columnId: updated.columnId,
      columnTitle: updated.column?.title || null,
      priority: updated.priority,
      dueDate: updated.dueDate ? updated.dueDate.toISOString() : null,
      link: `/boards/${updated.boardId}?taskId=${updated.id}`,
    };
  }

  private async resolveAssigneeNames(
    workspaceId: string,
    assigneeIds?: string[],
  ): Promise<string[]> {
    if (!assigneeIds || assigneeIds.length === 0) return [];
    const uniqueIds = Array.from(new Set(assigneeIds));
    const members = await this.memberRepo.find({
      where: { workspaceId, userId: In(uniqueIds) },
      relations: ['user'],
    });
    if (members.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more assigneeIds are not members of this workspace.',
      );
    }
    return members.map((m) => m.user?.name || m.userId);
  }
}
