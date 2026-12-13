import { ForbiddenException, ValidationPipe } from '@nestjs/common';
import {
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
  AutomationFrequency,
} from '../automations/interfaces/automation.interface';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { UpdateProjectSummaryDto } from './dto/project-summary.dto';
import { ProjectSummaryType } from './interfaces/project-summary.interface';
import { ProjectSummaryService } from './project-summary.service';
import { ProjectSummaryAiService } from './services/project-summary-ai.service';
import { ProjectSummaryDataService } from './services/project-summary-data.service';

describe('ProjectSummaryService & ProjectSummaryAiService', () => {
  it('blocks VIEWER role from creating a project summary', async () => {
    const memberRepo = {
      findOne: jest.fn().mockResolvedValue({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: WorkspaceRole.VIEWER,
      }),
    } as any;

    const service = new ProjectSummaryService(
      {} as any,
      {} as any,
      memberRepo,
      {} as any,
      {} as any,
      {} as any,
      { isLanguageSupported: () => true } as any,
      {} as any,
      {} as any,
    );

    await expect(
      service.createSummary('user-1', {
        title: 'Test Summary',
        workspaceId: 'ws-1',
        summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
        includeSections: {
          overview: true,
          completedTasks: true,
          pendingTasks: true,
          overdueTasks: true,
          memberProductivity: true,
          teamActivity: true,
        },
        aiConfig: { enabled: false, includeExternalResearch: false, prompt: null },
        scriptConfig: {
          enabled: false,
          language: 'javascript',
          code: '',
          inputConfig: {},
        },
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('does not call WebSearchService when external research is disabled', async () => {
    const webSearchMock = {
      isConfigured: jest.fn().mockReturnValue(true),
      search: jest.fn(),
    };
    const llmMock = {
      resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
      streamChatCompletion: jest.fn(),
    };
    const redisMock = {
      get: jest.fn(),
      getClient: jest.fn(),
    };
    const configMock = {
      get: jest.fn().mockReturnValue(150000),
    };

    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      webSearchMock as any,
      redisMock as any,
      configMock as any,
    );

    const res = await aiService.runOptionalExternalResearch({
      enabled: true,
      includeExternalResearch: false,
      prompt: 'Find latest React trends',
    });

    expect(res.executed).toBe(false);
    expect(webSearchMock.search).not.toHaveBeenCalled();
  });

  it('strips emails and UUIDs from external search queries and generates deterministic summary when AI disabled', async () => {
    const webSearchMock = {
      isConfigured: jest.fn().mockReturnValue(true),
      search: jest.fn().mockResolvedValue({
        available: true,
        query: 'kanban agile metrics',
        results: [
          {
            title: 'Agile Metrics Guide',
            url: 'https://example.com/agile',
            sourceName: 'example.com',
            publishedDate: '2026-01-01',
            snippet: 'Track cycle time and throughput.',
          },
        ],
      }),
    };
    const llmMock = {
      resolveProviderConfig: jest.fn().mockImplementation(() => {
        throw new Error('not configured');
      }),
    };
    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      webSearchMock as any,
      {} as any,
      { get: jest.fn().mockReturnValue(150000) } as any,
    );

    const research = await aiService.runOptionalExternalResearch({
      enabled: true,
      includeExternalResearch: true,
      prompt:
        'Check trends for alice@company.com on board 123e4567-e89b-12d3-a456-426614174000 kanban agile metrics',
    });

    expect(research.executed).toBe(true);
    expect(webSearchMock.search).toHaveBeenCalledTimes(1);
    const sentQuery = webSearchMock.search.mock.calls[0][0].query;
    expect(sentQuery).not.toContain('alice@company.com');
    expect(sentQuery).not.toContain('123e4567-e89b-12d3-a456-426614174000');

    const synth = await aiService.synthesizeSummary({
      userId: 'user-1',
      title: 'Weekly Check',
      internalData: {
        summaryType: ProjectSummaryType.WEEKLY_ACTIVITY,
        workspace: { id: 'ws-1', name: 'Core', slug: 'core', description: null },
        board: null,
        period: {
          type: 'WEEKLY',
          label: 'Dec 1 - Dec 7',
          startDate: '2026-12-01T00:00:00Z',
          endDate: '2026-12-08T00:00:00Z',
          timeZone: 'UTC',
        },
        counts: {
          boardsCount: 1,
          membersCount: 3,
          totalTasks: 10,
          completedTasks: 6,
          pendingTasks: 3,
          inProgressTasks: 1,
          overdueTasks: 1,
          completionPercentage: 60,
          newlyCreatedTasks: 4,
          totalActivitiesCount: 15,
        },
        completedTasks: [],
        pendingTasks: [],
        overdueTasks: [],
        memberProductivity: [],
        teamActivity: {
          totalActivitiesCount: 15,
          tasksCreatedCount: 4,
          tasksMovedCount: 5,
          assignmentsCount: 3,
          commentsCount: 2,
          completedTransitionsCount: 6,
          reopenedTasksCount: 0,
          recentActivities: [],
        },
        observations: [],
      },
      scriptResult: null,
      externalResearch: null,
      aiConfig: { enabled: false, includeExternalResearch: false, prompt: null },
    });

    expect(synth.aiUsed).toBe(false);
    expect(synth.markdown).toContain('## Internal Project Summary');
    expect(synth.markdown).toContain('60%');
  });

  it('creates a manual summary with nextRunAt null when frequency is MANUAL', async () => {
    const automationRepo = {
      create: jest.fn((v) => ({ id: 'sum-1', ...v })),
      save: jest.fn(async (v) => ({
        ...v,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      findOne: jest.fn(async () => ({
        id: 'sum-1',
        userId: 'user-1',
        workspaceId: 'ws-1',
        boardId: null,
        name: 'My Summary',
        description: null,
        actionType: AutomationActionType.PROJECT_SUMMARY,
        isEnabled: true,
        frequency: AutomationFrequency.MANUAL,
        executionTime: '09:00',
        timezone: 'UTC',
        dayOfWeek: null,
        dayOfMonth: null,
        customDaysOfWeek: null,
        customIntervalDays: null,
        startDate: null,
        endDate: null,
        nextRunAt: null,
        lastRunAt: null,
        lastStatus: null,
        lastError: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        actionConfig: {
          summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
          includeSections: {
            overview: true,
            completedTasks: true,
            pendingTasks: true,
            overdueTasks: true,
            memberProductivity: true,
            teamActivity: true,
          },
          aiConfig: { enabled: false, includeExternalResearch: false, prompt: null },
          scriptConfig: {
            enabled: false,
            name: 'Custom Script',
            description: null,
            language: 'javascript',
            code: '',
            inputConfig: {},
            allowExternalApi: false,
            allowedDomains: [],
          },
        },
      })),
    } as any;

    const memberRepo = {
      findOne: jest.fn().mockResolvedValue({
        workspaceId: 'ws-1',
        userId: 'user-1',
        role: WorkspaceRole.OWNER,
      }),
    } as any;

    const service = new ProjectSummaryService(
      automationRepo,
      {} as any,
      memberRepo,
      {} as any,
      {} as any,
      {} as any,
      { isLanguageSupported: () => true } as any,
      {} as any,
      {} as any,
    );

    const created = await service.createSummary('user-1', {
      title: 'My Summary',
      workspaceId: 'ws-1',
      summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
      includeSections: {
        overview: true,
        completedTasks: true,
        pendingTasks: true,
        overdueTasks: true,
        memberProductivity: true,
        teamActivity: true,
      },
      aiConfig: { enabled: false, includeExternalResearch: false, prompt: null },
      scriptConfig: {
        enabled: false,
        language: 'javascript',
        code: '',
        inputConfig: {},
      },
    });

    expect(created.frequency).toBe(AutomationFrequency.MANUAL);
    expect(created.nextRunAt).toBeNull();
    expect(created.canEdit).toBe(true);
    expect(created.canRun).toBe(true);
  });

  it('skips internal workspace queries when no data options are selected', async () => {
    const reportsService = {
      getConfiguredTimeZone: jest.fn().mockReturnValue('UTC'),
      calculateReport: jest.fn(),
    };
    const boardRepo = { count: jest.fn(), findOne: jest.fn() };
    const memberRepo = { count: jest.fn() };
    const columnRepo = { createQueryBuilder: jest.fn() };
    const taskRepo = { createQueryBuilder: jest.fn() };
    const workspaceRepo = {
      findOne: jest.fn().mockResolvedValue({
        id: 'ws-1',
        name: 'Core',
        slug: 'core',
        description: null,
      }),
    };

    const dataService = new ProjectSummaryDataService(
      boardRepo as any,
      columnRepo as any,
      taskRepo as any,
      memberRepo as any,
      reportsService as any,
      undefined,
      workspaceRepo as any,
    );

    const snapshot = await dataService.collectInternalData({
      workspaceId: 'ws-1',
      summaryType: ProjectSummaryType.WEEKLY_ACTIVITY,
      includeSections: {
        overview: false,
        completedTasks: false,
        pendingTasks: false,
        overdueTasks: false,
        memberProductivity: false,
        teamActivity: false,
        taskActivityHistory: false,
        commentsAndDiscussions: false,
      },
    });

    expect(snapshot.hasInternalData).toBe(false);
    expect(snapshot.counts).toEqual({});
    expect(snapshot.completedTasks).toEqual([]);
    expect(snapshot.pendingTasks).toEqual([]);
    expect(snapshot.overdueTasks).toEqual([]);
    expect(snapshot.memberProductivity).toEqual([]);
    expect(snapshot.teamActivity).toBeUndefined();
    expect(reportsService.calculateReport).not.toHaveBeenCalled();
    expect(boardRepo.count).not.toHaveBeenCalled();
    expect(memberRepo.count).not.toHaveBeenCalled();
    expect(taskRepo.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('asks for information when no data, script, external research, or prompt is provided', async () => {
    const llmMock = {
      resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
      streamChatCompletion: jest.fn(),
    };
    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      { isConfigured: () => false } as any,
      { get: jest.fn().mockResolvedValue(null), getClient: jest.fn() } as any,
      { get: jest.fn().mockReturnValue(150000) } as any,
    );

    const synth = await aiService.synthesizeSummary({
      userId: 'user-1',
      title: 'Empty Summary',
      internalData: {
        summaryType: ProjectSummaryType.WEEKLY_ACTIVITY,
        hasInternalData: false,
        includedSections: {
          overview: false,
          completedTasks: false,
          pendingTasks: false,
          overdueTasks: false,
          memberProductivity: false,
          teamActivity: false,
          taskActivityHistory: false,
          commentsAndDiscussions: false,
        },
        workspace: { id: 'ws-1', name: 'Core', slug: 'core', description: null },
        board: null,
        period: {
          type: 'WEEKLY',
          label: 'Dec 1 - Dec 7',
          startDate: '2026-12-01T00:00:00Z',
          endDate: '2026-12-08T00:00:00Z',
          timeZone: 'UTC',
        },
        counts: {},
        completedTasks: [],
        pendingTasks: [],
        overdueTasks: [],
        memberProductivity: [],
        observations: [],
      },
      scriptResult: null,
      externalResearch: null,
      aiConfig: { enabled: true, includeExternalResearch: false, prompt: null },
    });

    expect(llmMock.streamChatCompletion).not.toHaveBeenCalled();
    expect(synth.markdown).toContain('More Information Required');
  });

  it('passes only selected internal sections to LLM and omits unselected keys', async () => {
    const llmMock = {
      resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
      streamChatCompletion: jest.fn().mockResolvedValue({
        provider: 'openai',
        model: 'gpt-4o-mini',
        content: '## Internal Project Summary\nScoped summary.',
        toolCalls: [],
        usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
      }),
    };
    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      { isConfigured: () => false } as any,
      {
        get: jest.fn().mockResolvedValue(null),
        getClient: jest.fn().mockReturnValue({ incrby: jest.fn(), expire: jest.fn() }),
      } as any,
      { get: jest.fn().mockReturnValue(150000) } as any,
    );

    await aiService.synthesizeSummary({
      userId: 'user-1',
      title: 'Overview + Completion Only',
      internalData: {
        summaryType: ProjectSummaryType.WEEKLY_ACTIVITY,
        hasInternalData: true,
        includedSections: {
          overview: true,
          completedTasks: true,
          pendingTasks: false,
          overdueTasks: false,
          memberProductivity: false,
          teamActivity: false,
          taskActivityHistory: false,
          commentsAndDiscussions: false,
        },
        workspace: { id: 'ws-1', name: 'Core', slug: 'core', description: null },
        board: null,
        period: {
          type: 'WEEKLY',
          label: 'Dec 1 - Dec 7',
          startDate: '2026-12-01T00:00:00Z',
          endDate: '2026-12-08T00:00:00Z',
          timeZone: 'UTC',
        },
        counts: { boardsCount: 2, membersCount: 5, totalTasks: 10, completedTasks: 6 },
        completedTasks: [
          {
            id: 't-1',
            title: 'Ship API',
            boardTitle: 'Main',
            columnTitle: 'Done',
            priority: 'HIGH',
            assignees: ['Alice'],
            dueDate: null,
            completedAt: '2026-12-05T10:00:00Z',
          },
        ],
        pendingTasks: [
          {
            id: 't-2',
            title: 'SECRET_UNSELECTED_PENDING',
            boardTitle: 'Main',
            columnTitle: 'Todo',
            priority: 'LOW',
            assignees: [],
            dueDate: null,
            completedAt: null,
          },
        ],
        overdueTasks: [],
        memberProductivity: [],
        observations: [],
      },
      scriptResult: null,
      externalResearch: null,
      aiConfig: { enabled: true, includeExternalResearch: false, prompt: null },
    });

    expect(llmMock.streamChatCompletion).toHaveBeenCalledTimes(1);
    const userMsg = llmMock.streamChatCompletion.mock.calls[0][0].messages[1].content;
    expect(userMsg).toContain('Ship API');
    expect(userMsg).not.toContain('SECRET_UNSELECTED_PENDING');
    expect(userMsg).not.toContain('"pendingTasks"');
    expect(userMsg).not.toContain('"overdueTasks"');
    expect(userMsg).not.toContain('"memberProductivity"');
    expect(userMsg).not.toContain('"teamActivity"');
  });

  it('validates Edit payloads cleanly with strict ValidationPipe and updates existing card without duplicating', async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    });

    const rawUpdateBody = {
      title: 'Updated Weekly Summary',
      description: 'Updated description',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      boardId: null,
      summaryType: ProjectSummaryType.TASK_COMPLETION,
      includeSections: {
        overview: true,
        completedTasks: true,
        pendingTasks: false,
        overdueTasks: false,
        memberProductivity: false,
        teamActivity: false,
        taskActivityHistory: false,
        commentsAndDiscussions: false,
      },
      customStartDate: null,
      customEndDate: null,
      aiConfig: {
        enabled: true,
        includeExternalResearch: false,
        prompt: null,
      },
      scriptConfig: {
        enabled: true,
        name: 'Updated Script',
        description: 'Calculates ratio',
        language: 'javascript',
        code: 'return { ok: true };',
        inputConfig: { threshold: 90 },
        allowExternalApi: false,
        allowedDomains: [],
        lastTestedAt: null,
      },
      isEnabled: true,
      frequency: AutomationFrequency.DAILY,
      executionTime: '10:30',
      timezone: 'UTC',
      dayOfWeek: null,
      dayOfMonth: null,
    };

    const validatedDto = (await pipe.transform(rawUpdateBody, {
      type: 'body',
      metatype: UpdateProjectSummaryDto,
    })) as UpdateProjectSummaryDto;

    expect(validatedDto.title).toBe('Updated Weekly Summary');
    expect(validatedDto.boardId).toBeNull();

    const existingEntity: any = {
      id: 'sum-1',
      userId: 'user-1',
      workspaceId: '11111111-1111-4111-8111-111111111111',
      boardId: '22222222-2222-4222-8222-222222222222',
      board: { id: '22222222-2222-4222-8222-222222222222', title: 'Old Board' },
      workspace: { id: '11111111-1111-4111-8111-111111111111', name: 'Core', slug: 'core' },
      name: 'Original Title',
      description: null,
      actionType: AutomationActionType.PROJECT_SUMMARY,
      isEnabled: true,
      frequency: AutomationFrequency.MANUAL,
      executionTime: '09:00',
      timezone: 'UTC',
      dayOfWeek: null,
      dayOfMonth: null,
      customDaysOfWeek: null,
      customIntervalDays: null,
      startDate: null,
      endDate: null,
      nextRunAt: null,
      lastRunAt: null,
      lastStatus: null,
      lastError: null,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
      actionConfig: {
        summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
        includeSections: {
          overview: true,
          completedTasks: false,
          pendingTasks: false,
          overdueTasks: false,
          memberProductivity: false,
          teamActivity: false,
        },
        aiConfig: { enabled: true, includeExternalResearch: true, prompt: 'trends' },
        scriptConfig: {
          enabled: false,
          name: 'Custom Script',
          description: null,
          language: 'javascript',
          code: '',
          inputConfig: {},
          allowExternalApi: false,
          allowedDomains: [],
        },
      },
    };

    const automationRepo = {
      create: jest.fn(),
      findOne: jest.fn().mockImplementation(async () => ({
        ...existingEntity,
        board: existingEntity.boardId
          ? { id: existingEntity.boardId, title: 'Board' }
          : null,
        workspace: { id: existingEntity.workspaceId, name: 'Core', slug: 'core' },
      })),
      save: jest.fn().mockImplementation(async (ent) => {
        expect(ent.board).toBeUndefined();
        expect(ent.workspace).toBeUndefined();
        expect(ent.boardId).toBeNull();
        expect(ent.name).toBe('Updated Weekly Summary');
        ent.updatedAt = new Date('2026-12-10T06:00:00Z');
        Object.assign(existingEntity, ent);
        return ent;
      }),
    } as any;

    const executionRepo = {
      find: jest.fn().mockResolvedValue([]),
    } as any;

    const memberRepo = {
      findOne: jest.fn().mockResolvedValue({
        workspaceId: '11111111-1111-4111-8111-111111111111',
        userId: 'user-1',
        role: WorkspaceRole.OWNER,
      }),
    } as any;

    const service = new ProjectSummaryService(
      automationRepo,
      executionRepo,
      memberRepo,
      {} as any,
      { assertBoardAccess: jest.fn().mockResolvedValue(true) } as any,
      {} as any,
      {
        isLanguageSupported: () => true,
        analyzeScript: jest.fn().mockResolvedValue({
          metadata: { validSyntax: true, safe: true, blockedReasons: [] },
        }),
      } as any,
      {} as any,
      {} as any,
    );

    const updated = await service.updateSummary('user-1', 'sum-1', validatedDto);

    expect(automationRepo.create).not.toHaveBeenCalled();
    expect(automationRepo.save).toHaveBeenCalledTimes(1);
    expect(updated.id).toBe('sum-1');
    expect(updated.title).toBe('Updated Weekly Summary');
    expect(updated.boardId).toBeNull();
    expect(updated.summaryType).toBe(ProjectSummaryType.TASK_COMPLETION);
    expect(updated.config.scriptConfig.enabled).toBe(true);
    expect(updated.config.scriptConfig.name).toBe('Updated Script');
    expect(updated.frequency).toBe(AutomationFrequency.DAILY);
  });

  it('extracts requested result counts from AI Research prompts and bounds search results accordingly', async () => {
    const makeCitations = (count: number) =>
      Array.from({ length: count }, (_, idx) => ({
        title: `Article ${idx + 1}`,
        url: `https://example.com/article-${idx + 1}`,
        sourceName: 'example.com',
        publishedDate: '2026-12-10',
        snippet: `Summary for article ${idx + 1}`,
      }));

    const webSearchMock = {
      isConfigured: jest.fn().mockReturnValue(true),
      search: jest
        .fn()
        .mockResolvedValueOnce({
          available: true,
          query: 'AI news',
          results: makeCitations(6),
        })
        .mockResolvedValueOnce({
          available: true,
          query: 'TypeScript frameworks',
          results: makeCitations(10),
        })
        .mockResolvedValueOnce({
          available: true,
          query: 'quantum compilers',
          results: makeCitations(2),
        }),
    };
    const llmMock = {
      resolveProviderConfig: jest.fn(() => {
        throw new Error('No LLM');
      }),
    };
    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      webSearchMock as any,
      { get: jest.fn() } as any,
      { get: jest.fn().mockReturnValue(150000) } as any,
    );

    expect(aiService.extractRequestedResultCount('Give me 3 news articles')).toBe(3);
    expect(aiService.extractRequestedResultCount('Find top 5 AI trends')).toBe(5);
    expect(aiService.extractRequestedResultCount('Show 10 results about NestJS')).toBe(10);
    expect(aiService.extractRequestedResultCount('Find three latest updates')).toBe(3);
    expect(aiService.extractRequestedResultCount('Summarize activity for last 7 days')).toBeNull();
    expect(aiService.extractRequestedResultCount('Latest React trends')).toBeNull();

    const res3 = await aiService.runOptionalExternalResearch({
      enabled: true,
      includeExternalResearch: true,
      prompt: 'Find 3 latest AI news articles',
    });
    expect(webSearchMock.search).toHaveBeenNthCalledWith(1, {
      query: 'Find 3 latest AI news articles',
      topic: 'news',
      maxResults: 3,
    });
    expect(res3.requestedCount).toBe(3);
    expect(res3.citations).toHaveLength(3);

    const res10 = await aiService.runOptionalExternalResearch({
      enabled: true,
      includeExternalResearch: true,
      prompt: 'Get 10 articles on TypeScript frameworks',
    });
    expect(webSearchMock.search).toHaveBeenNthCalledWith(2, {
      query: 'Get 10 articles on TypeScript frameworks',
      topic: 'general',
      maxResults: 10,
    });
    expect(res10.requestedCount).toBe(10);
    expect(res10.citations).toHaveLength(10);

    const resShortfall = await aiService.runOptionalExternalResearch({
      enabled: true,
      includeExternalResearch: true,
      prompt: 'Find 5 reports on quantum compilers',
    });
    expect(resShortfall.requestedCount).toBe(5);
    expect(resShortfall.citations).toHaveLength(2);
    expect(resShortfall.summary).toMatch(/2 of 5/i);
  });

  it('returns per-execution resultSummary and respects explicit executionId in getSummaryDetail', async () => {
    const entity: any = {
      id: 'sum-hist',
      userId: 'user-1',
      workspaceId: 'ws-1',
      boardId: null,
      workspace: { id: 'ws-1', name: 'Engineering', slug: 'engineering' },
      board: null,
      name: 'Daily Digest',
      description: null,
      actionType: AutomationActionType.PROJECT_SUMMARY,
      isEnabled: true,
      frequency: AutomationFrequency.MANUAL,
      executionTime: '09:00',
      timezone: 'UTC',
      dayOfWeek: null,
      dayOfMonth: null,
      customDaysOfWeek: null,
      customIntervalDays: null,
      startDate: null,
      endDate: null,
      nextRunAt: null,
      lastRunAt: new Date('2026-12-10T10:00:00Z'),
      lastStatus: AutomationExecutionStatus.SUCCESS,
      lastError: null,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-10T10:00:00Z'),
      actionConfig: {
        summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
        includeSections: { overview: true },
        aiConfig: { enabled: true, includeExternalResearch: false, prompt: null },
        scriptConfig: { enabled: false, language: 'javascript', code: '' },
      },
    };

    const exec2: any = {
      id: 'exec-2',
      automationId: 'sum-hist',
      status: AutomationExecutionStatus.SUCCESS,
      triggerSource: AutomationExecutionTriggerSource.MANUAL,
      startedAt: new Date('2026-12-10T10:00:00Z'),
      finishedAt: new Date('2026-12-10T10:00:02Z'),
      attempt: 1,
      errorMessage: null,
      resultSummary: { finalSummaryMarkdown: '# Latest Run Output' },
    };
    const exec1: any = {
      id: 'exec-1',
      automationId: 'sum-hist',
      status: AutomationExecutionStatus.SUCCESS,
      triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
      startedAt: new Date('2026-12-09T10:00:00Z'),
      finishedAt: new Date('2026-12-09T10:00:01Z'),
      attempt: 1,
      errorMessage: null,
      resultSummary: { finalSummaryMarkdown: '# Older Historical Run Output' },
    };

    const service = new ProjectSummaryService(
      { findOne: jest.fn().mockResolvedValue(entity) } as any,
      { find: jest.fn().mockResolvedValue([exec2, exec1]) } as any,
      {
        findOne: jest.fn().mockResolvedValue({
          workspaceId: 'ws-1',
          userId: 'user-1',
          role: WorkspaceRole.OWNER,
        }),
      } as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    const detailHistorical = await service.getSummaryDetail('user-1', 'sum-hist', 'exec-1');
    expect(detailHistorical.latestResult?.finalSummaryMarkdown).toBe(
      '# Older Historical Run Output',
    );
    expect(detailHistorical.executions).toHaveLength(2);
    expect(detailHistorical.executions[0].resultSummary?.finalSummaryMarkdown).toBe(
      '# Latest Run Output',
    );
    expect(detailHistorical.executions[1].resultSummary?.finalSummaryMarkdown).toBe(
      '# Older Historical Run Output',
    );
    expect(detailHistorical.executions[1].durationMs).toBe(1000);
  });

  it('enforces report formatting guidelines and normalizes AI-generated Markdown output', async () => {
    let systemPromptCaptured = '';
    const llmMock = {
      resolveProviderConfig: jest.fn().mockReturnValue({ provider: 'openai' }),
      streamChatCompletion: jest.fn(async (opts: any) => {
        systemPromptCaptured = opts.messages[0].content;
        return {
          provider: 'openai',
          model: 'gpt-4o-mini',
          content: [
            '```markdown',
            '# Project Report',
            'Concise overview.',
            '## Key Features',
            '- **Boards:** Interactive task tracking.',
            '- **Analytics:** Real-time metrics.',
            '',
            '',
            '',
            '## Technical Notes',
            '```json',
            '{  "keep": true  }',
            '```',
            '```',
          ].join('\n'),
          toolCalls: [],
          usage: { promptTokens: 50, completionTokens: 60, totalTokens: 110 },
        };
      }),
    };

    const aiService = new ProjectSummaryAiService(
      llmMock as any,
      { isConfigured: () => false } as any,
      { get: jest.fn().mockResolvedValue(null), getClient: jest.fn() } as any,
      { get: jest.fn().mockReturnValue(150000) } as any,
    );

    const synth = await aiService.synthesizeSummary({
      userId: 'user-1',
      title: 'Project Report',
      internalData: {
        summaryType: ProjectSummaryType.WORKSPACE_OVERVIEW,
        hasInternalData: false,
        workspace: { id: 'ws-1', name: 'Core', slug: 'core', description: null },
        board: null,
        period: {
          type: 'WEEKLY',
          label: 'Dec 1 - Dec 7',
          startDate: '2026-12-01T00:00:00Z',
          endDate: '2026-12-08T00:00:00Z',
          timeZone: 'UTC',
        },
        counts: {},
        completedTasks: [],
        pendingTasks: [],
        overdueTasks: [],
        memberProductivity: [],
        observations: [],
      },
      scriptResult: null,
      externalResearch: null,
      aiConfig: {
        enabled: true,
        includeExternalResearch: false,
        prompt: 'Give me an executive overview of the project features.',
      },
    });

    expect(systemPromptCaptured).toContain('REPORT FORMATTING & PRESENTATION STANDARDS');
    expect(systemPromptCaptured).toContain('DYNAMIC STRUCTURE');
    expect(systemPromptCaptured).toContain('STRICT TECHNICAL NOISE PROHIBITION');
    expect(synth.aiUsed).toBe(true);
    expect(synth.markdown.startsWith('# Project Report')).toBe(true);
    expect(synth.markdown).not.toContain('```markdown');
    expect(synth.markdown).not.toContain('\n\n\n');
    expect(synth.markdown).toContain('## Key Features\n\n- **Boards:**');
    expect(synth.markdown).toContain('```json\n{  "keep": true  }\n```');
  });
});
