import { ForbiddenException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { AiToolExecutionEntity } from '../entities/ai-tool-execution.entity';
import {
  AiExecutionContext,
  AiToolExecutionStatus,
} from '../interfaces/ai-assistant.interface';
import { AiToolRegistryService } from './ai-tool-registry.service';

describe('AiToolRegistryService', () => {
  let service: AiToolRegistryService;
  let executionRepo: jest.Mocked<Repository<AiToolExecutionEntity>>;
  let analyticsTools: any;
  let actionTools: any;
  let webSearchService: any;
  let automationTools: any;

  const baseCtx: AiExecutionContext = {
    userId: '11111111-1111-4111-8111-111111111111',
    userName: 'Rushi',
    userEmail: 'rushi@kanbansync.dev',
    conversationId: '22222222-2222-4222-8222-222222222222',
    workspaceId: '33333333-3333-4333-8333-333333333333',
    workspaceName: 'Engineering',
    workspaceRole: WorkspaceRole.MEMBER,
    timeZone: 'UTC',
  };

  beforeEach(() => {
    executionRepo = {
      create: jest.fn((dto: any) => ({ id: 'exec-1', ...dto })),
      save: jest.fn(async (entity: any) => ({ id: 'exec-1', ...entity })),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    } as any;

    analyticsTools = {
      getWorkspaceOverview: jest.fn(),
      queryTasks: jest.fn(),
      getTeamWorkload: jest.fn(async () => ({ members: [{ name: 'Rushi', pendingTasks: 4 }] })),
      getWorkspaceActivity: jest.fn(),
      generateProjectReport: jest.fn(),
    };

    actionTools = {
      buildCreateTaskPreview: jest.fn(async (_ctx, args, execId, expiresAt) => ({
        executionId: execId,
        toolName: 'create_task',
        actionTitle: `Create task "${args.title}"`,
        summary: `Create "${args.title}"`,
        workspaceId: baseCtx.workspaceId!,
        details: { Title: args.title },
        status: AiToolExecutionStatus.PENDING_CONFIRMATION,
        expiresAt: expiresAt.toISOString(),
      })),
      executeCreateTask: jest.fn(async (_ctx, args) => ({
        taskId: '44444444-4444-4444-8444-444444444444',
        title: args.title,
        boardId: args.boardId,
        boardTitle: 'Sprint Board',
        columnTitle: 'To Do',
      })),
      buildUpdateTaskPreview: jest.fn(),
      executeUpdateTask: jest.fn(),
    };

    webSearchService = {
      isConfigured: jest.fn(() => true),
      search: jest.fn(async () => ({
        available: true,
        query: 'latest AI news',
        results: [
          {
            title: 'AI News Today',
            url: 'https://example.com/ai-news',
            sourceName: 'example.com',
            publishedDate: '2026-12-01',
            snippet: 'Top AI update.',
          },
        ],
      })),
    };

    automationTools = {
      analyzeScript: jest.fn(),
      listWorkspaceAutomations: jest.fn(async () => ({ count: 0, automations: [] })),
      buildCreateAutomationPreview: jest.fn(),
      executeCreateAutomation: jest.fn(),
    };

    service = new AiToolRegistryService(
      executionRepo,
      analyticsTools,
      actionTools,
      webSearchService,
      automationTools,
    );
  });

  it('hides mutating tools from VIEWER role and exposes read tools', () => {
    const defs = service.getDefinitionsForContext({
      ...baseCtx,
      workspaceRole: WorkspaceRole.VIEWER,
    });
    const names = defs.map((d) => d.name);
    expect(names).toContain('query_tasks');
    expect(names).toContain('web_search');
    expect(names).not.toContain('create_task');
    expect(names).not.toContain('update_task');
  });

  it('blocks VIEWER from executing create_task even if invoked directly', async () => {
    const res = await service.dispatchToolCall(
      { ...baseCtx, workspaceRole: WorkspaceRole.VIEWER },
      'create_task',
      {
        boardId: '55555555-5555-4555-8555-555555555555',
        columnId: '66666666-6666-4666-8666-666666666666',
        title: 'Unauthorized Task',
      },
    );
    expect(res.ok).toBe(false);
    expect(res.output.error).toContain('Permission denied');
    expect(actionTools.buildCreateTaskPreview).not.toHaveBeenCalled();
  });

  it('pauses mutating create_task with PENDING_CONFIRMATION instead of executing immediately', async () => {
    const res = await service.dispatchToolCall(baseCtx, 'create_task', {
      boardId: '55555555-5555-4555-8555-555555555555',
      columnId: '66666666-6666-4666-8666-666666666666',
      title: 'Implement OAuth',
    });

    expect(res.ok).toBe(true);
    expect(res.requiresConfirmation).toBe(true);
    expect(res.pendingAction?.status).toBe(
      AiToolExecutionStatus.PENDING_CONFIRMATION,
    );
    expect(actionTools.executeCreateTask).not.toHaveBeenCalled();
  });

  it('executes confirmed action only for owning user with non-VIEWER role', async () => {
    executionRepo.findOne.mockResolvedValue({
      id: 'exec-1',
      conversationId: baseCtx.conversationId,
      userId: baseCtx.userId,
      workspaceId: baseCtx.workspaceId,
      toolName: 'create_task',
      argumentsJson: {
        boardId: '55555555-5555-4555-8555-555555555555',
        columnId: '66666666-6666-4666-8666-666666666666',
        title: 'Confirmed Task',
      },
      status: AiToolExecutionStatus.PENDING_CONFIRMATION,
      expiresAt: new Date(Date.now() + 60000),
    } as any);

    await expect(
      service.confirmExecution('exec-1', {
        ...baseCtx,
        userId: '99999999-9999-4999-8999-999999999999',
      }),
    ).rejects.toThrow(ForbiddenException);

    const confirmed = await service.confirmExecution('exec-1', baseCtx);
    expect(confirmed.result.title).toBe('Confirmed Task');
    expect(actionTools.executeCreateTask).toHaveBeenCalledTimes(1);
  });

  it('validates tool arguments with Zod and returns error for malformed UUIDs', async () => {
    const res = await service.dispatchToolCall(baseCtx, 'query_tasks', {
      boardId: 'not-a-uuid',
    });
    expect(res.ok).toBe(false);
    expect(res.output.error).toBe('Invalid tool arguments');
  });

  it('returns citations when web_search succeeds', async () => {
    const res = await service.dispatchToolCall(baseCtx, 'web_search', {
      query: 'latest AI news',
      topic: 'news',
    });
    expect(res.ok).toBe(true);
    expect(res.citations).toHaveLength(1);
    expect(res.citations?.[0].sourceName).toBe('example.com');
  });
});
