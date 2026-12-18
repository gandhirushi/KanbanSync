import { ForbiddenException } from '@nestjs/common';
import { AuditContextService } from '../common/audit/audit-context.service';
import { AuditSubscriber } from '../common/audit/audit.subscriber';
import { AddAutomationAuditAndActivitySupport1760000000000 } from '../database/migrations/1760000000000-AddAutomationAuditAndActivitySupport';
import { ProjectSummaryType } from '../project-summary/interfaces/project-summary.interface';
import { ProjectSummaryService } from '../project-summary/project-summary.service';
import { ActivityAction } from '../shared/enums/activity-action.enum';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { AutomationsService } from './automations.service';
import { AutomationEntity } from './entities/automation.entity';
import {
  AutomationActionType,
  AutomationExecutionStatus,
  AutomationExecutionTriggerSource,
  AutomationFrequency,
  AutomationSourceMode,
  AutomationTriggerType,
} from './interfaces/automation.interface';
import { AutomationExecutionService } from './services/automation-execution.service';
import { AutomationSchedulerService } from './services/automation-scheduler.service';
import { AutomationValidationService } from './services/automation-validation.service';

const RUSHI_ID = '11111111-1111-4111-8111-111111111111'; // Workspace Owner
const KATHAN_ID = '22222222-2222-4222-8222-222222222222'; // Workspace Member
const MEERA_ID = '33333333-3333-4333-8333-333333333333'; // Workspace Member
const ADMIN_ID = '44444444-4444-4444-8444-444444444444'; // Workspace Admin (non-owner)
const OUTSIDER_ID = '55555555-5555-4555-8555-555555555555'; // Owner of another workspace
const WORKSPACE_RUSHI = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const WORKSPACE_OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('Workspace Owner – Manage Member Automations', () => {
  let automationStore: Map<string, any>;
  let executionStore: Map<string, any>;
  let activityLogs: any[];
  let usersById: Record<string, { id: string; name: string; email: string }>;
  let memberships: Array<{
    workspaceId: string;
    userId: string;
    role: WorkspaceRole;
    workspace: { id: string; name: string; slug: string; ownerId: string };
  }>;

  let automationRepo: any;
  let executionRepo: any;
  let memberRepo: any;
  let boardRepo: any;
  let activityLogsService: any;
  let validationService: AutomationValidationService;
  let executionService: AutomationExecutionService;
  let schedulerService: AutomationSchedulerService;
  let automationsService: AutomationsService;
  let projectSummaryService: ProjectSummaryService;

  beforeEach(() => {
    automationStore = new Map();
    executionStore = new Map();
    activityLogs = [];

    usersById = {
      [RUSHI_ID]: { id: RUSHI_ID, name: 'Rushi', email: 'rushi@kanbansync.io' },
      [KATHAN_ID]: { id: KATHAN_ID, name: 'Kathan', email: 'kathan@kanbansync.io' },
      [MEERA_ID]: { id: MEERA_ID, name: 'Meera', email: 'meera@kanbansync.io' },
      [ADMIN_ID]: { id: ADMIN_ID, name: 'Admin', email: 'admin@kanbansync.io' },
      [OUTSIDER_ID]: {
        id: OUTSIDER_ID,
        name: 'Outsider',
        email: 'outsider@other.io',
      },
    };

    const rushiWorkspace = {
      id: WORKSPACE_RUSHI,
      name: 'KanbanSync',
      slug: 'kanbansync',
      ownerId: RUSHI_ID,
    };
    const otherWorkspace = {
      id: WORKSPACE_OTHER,
      name: 'External Workspace',
      slug: 'external',
      ownerId: OUTSIDER_ID,
    };

    memberships = [
      {
        workspaceId: WORKSPACE_RUSHI,
        userId: RUSHI_ID,
        role: WorkspaceRole.OWNER,
        workspace: rushiWorkspace,
      },
      {
        workspaceId: WORKSPACE_RUSHI,
        userId: KATHAN_ID,
        role: WorkspaceRole.MEMBER,
        workspace: rushiWorkspace,
      },
      {
        workspaceId: WORKSPACE_RUSHI,
        userId: MEERA_ID,
        role: WorkspaceRole.MEMBER,
        workspace: rushiWorkspace,
      },
      {
        workspaceId: WORKSPACE_RUSHI,
        userId: ADMIN_ID,
        role: WorkspaceRole.ADMIN,
        workspace: rushiWorkspace,
      },
      {
        workspaceId: WORKSPACE_OTHER,
        userId: OUTSIDER_ID,
        role: WorkspaceRole.OWNER,
        workspace: otherWorkspace,
      },
    ];

    let autoSeq = 1;
    let execSeq = 1;

    const matchesWhere = (row: any, where: any): boolean => {
      if (!where) return true;
      if (Array.isArray(where)) {
        return where.some((clause) => matchesWhere(row, clause));
      }
      for (const [key, expected] of Object.entries(where)) {
        if (expected && typeof expected === 'object' && '_type' in expected) {
          const typed = expected as { _type: string; _value: any };
          if (typed._type === 'in') {
            if (!typed._value.includes(row[key])) return false;
          } else if (typed._type === 'lessThanOrEqual') {
            if (!row[key] || new Date(row[key]) > new Date(typed._value)) {
              return false;
            }
          }
        } else if (row[key] !== expected) {
          return false;
        }
      }
      return true;
    };

    const hydrateAutomation = (row: any) => ({
      ...row,
      workspace:
        row.workspaceId === WORKSPACE_RUSHI ? rushiWorkspace : otherWorkspace,
      board: null,
      user: usersById[row.userId] || null,
      creator: usersById[row.createdBy || row.userId] || null,
      updater: row.updatedBy ? usersById[row.updatedBy] || null : null,
    });

    automationRepo = {
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn(async (entity: any) => {
        const id =
          entity.id ||
          `99999999-0000-4000-8000-${String(autoSeq++).padStart(12, '0')}`;
        const existing = automationStore.get(id);
        const saved = {
          ...entity,
          id,
          createdAt: existing?.createdAt || entity.createdAt || new Date(),
          updatedAt: new Date(),
          createdBy: existing?.createdBy ?? entity.createdBy ?? entity.userId,
        };
        automationStore.set(id, saved);
        return saved;
      }),
      findOne: jest.fn(async ({ where }: any) => {
        const found = automationStore.get(where.id);
        if (!found) return null;
        if (where.actionType && found.actionType !== where.actionType) {
          return null;
        }
        return hydrateAutomation(found);
      }),
      find: jest.fn(async ({ where }: any) =>
        Array.from(automationStore.values())
          .filter((row) => matchesWhere(row, where))
          .map(hydrateAutomation),
      ),
      count: jest.fn(async ({ where }: any) =>
        Array.from(automationStore.values()).filter((row) =>
          matchesWhere(row, where),
        ).length,
      ),
      update: jest.fn(async (id: string, patch: any) => {
        const existing = automationStore.get(id);
        if (existing) {
          automationStore.set(id, { ...existing, ...patch });
        }
      }),
      remove: jest.fn(async (entity: any) => {
        automationStore.delete(entity.id);
        return entity;
      }),
      createQueryBuilder: jest.fn(() => {
        let targetId: string;
        let expectedEnabled: boolean;
        let expectedNextRunAt: Date;
        let setData: any = {};
        const qb: any = {
          update: () => qb,
          set: (data: any) => {
            setData = data;
            return qb;
          },
          where: (_sql: string, params: any) => {
            targetId = params.id;
            return qb;
          },
          andWhere: (sql: string, params: any) => {
            if (sql.includes('is_enabled')) expectedEnabled = params.enabled;
            if (sql.includes('next_run_at')) expectedNextRunAt = params.expected;
            return qb;
          },
          execute: async () => {
            const row = automationStore.get(targetId);
            if (
              row &&
              row.isEnabled === expectedEnabled &&
              row.nextRunAt?.getTime() === expectedNextRunAt?.getTime()
            ) {
              automationStore.set(targetId, { ...row, ...setData });
              return { affected: 1 };
            }
            return { affected: 0 };
          },
        };
        return qb;
      }),
    };

    executionRepo = {
      create: jest.fn((data: any) => ({ ...data })),
      save: jest.fn(async (entity: any) => {
        const id = entity.id || `exec-${execSeq++}`;
        const saved = { ...entity, id, createdAt: new Date() };
        executionStore.set(id, saved);
        return saved;
      }),
      find: jest.fn(async ({ where }: any) =>
        Array.from(executionStore.values()).filter(
          (e) => e.automationId === where.automationId,
        ),
      ),
      update: jest.fn(async (id: string, patch: any) => {
        const existing = executionStore.get(id);
        if (existing) {
          executionStore.set(id, { ...existing, ...patch });
        }
      }),
    };

    memberRepo = {
      findOne: jest.fn(async ({ where }: any) =>
        memberships.find(
          (m) => m.workspaceId === where.workspaceId && m.userId === where.userId,
        ) || null,
      ),
      find: jest.fn(async ({ where }: any) =>
        memberships.filter((m) => m.userId === where.userId),
      ),
    };

    boardRepo = { findOne: jest.fn(async () => null) };

    activityLogsService = {
      create: jest.fn(async (data: any) => {
        const log = {
          id: `log-${activityLogs.length + 1}`,
          ...data,
          createdAt: new Date(),
        };
        activityLogs.push(log);
        return log;
      }),
    };

    validationService = new AutomationValidationService(
      automationRepo,
      memberRepo,
      boardRepo,
    );

    const mockMailService = {
      sendEmail: jest.fn(async () => ({
        sent: true,
        simulated: true,
        recipientCount: 1,
      })),
    };
    const mockReportsService = {
      calculateReport: jest.fn(async () => ({
        workspace: { id: WORKSPACE_RUSHI, name: 'KanbanSync', slug: 'kanbansync' },
        period: {
          type: ReportPeriodType.DAILY,
          key: '2026-12-18',
          label: 'Today',
        },
        taskStatistics: {
          totalTasks: 5,
          completedTasks: 2,
          inProgressTasks: 1,
          pendingTasks: 2,
          overdueTasks: 0,
          memberTaskCounts: [],
        },
        productivityAnalytics: {
          completionPercentage: 40,
          createdInPeriod: 3,
          completedInPeriod: 2,
        },
      })),
    };

    const columnRepoMock = {
      createQueryBuilder: jest.fn(() => {
        const qb: any = {
          innerJoin: () => qb,
          select: () => qb,
          where: () => qb,
          andWhere: () => qb,
          getRawMany: async () => [],
        };
        return qb;
      }),
    };
    const taskRepoMock = {
      createQueryBuilder: jest.fn(() => {
        const qb: any = {
          innerJoinAndSelect: () => qb,
          leftJoinAndSelect: () => qb,
          where: () => qb,
          andWhere: () => qb,
          orderBy: () => qb,
          addOrderBy: () => qb,
          take: () => qb,
          getMany: async () => [],
        };
        return qb;
      }),
    };

    executionService = new AutomationExecutionService(
      automationRepo,
      executionRepo,
      memberRepo,
      boardRepo,
      columnRepoMock as any,
      taskRepoMock as any,
      mockReportsService as any,
      {} as any,
      mockMailService as any,
    );

    schedulerService = new AutomationSchedulerService(
      { get: jest.fn() } as any,
      automationRepo,
      executionRepo,
      executionService,
      { getClient: () => ({ set: jest.fn(async () => 'OK') }) } as any,
    );

    automationsService = new AutomationsService(
      automationRepo,
      executionRepo,
      validationService,
      executionService,
      activityLogsService,
    );

    projectSummaryService = new ProjectSummaryService(
      automationRepo,
      executionRepo,
      memberRepo,
      boardRepo,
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
      {} as any,
      {} as any,
      activityLogsService,
    );
  });

  const createMemberAutomation = (
    creatorId: string,
    name: string,
    sourceMode: AutomationSourceMode = AutomationSourceMode.SCRIPT_ASSISTED,
  ) =>
    automationsService.createFromDraft(creatorId, {
      name,
      description: `${name} description`,
      sourceMode,
      actionType: AutomationActionType.SEND_PROJECT_REPORT,
      triggerType: AutomationTriggerType.SCHEDULED,
      frequency: AutomationFrequency.DAILY,
      executionTime: '09:00',
      timezone: 'Asia/Kolkata',
      workspaceId: WORKSPACE_RUSHI,
      boardId: null,
      recipients: ['team@kanbansync.io'],
      ccEmails: ['rushi@kanbansync.io'],
      isEnabled: true,
      actionConfig: {
        reportPeriod: ReportPeriodType.DAILY,
        includeSections: {
          completedTasks: true,
          pendingTasks: true,
          overdueTasks: true,
          memberProductivity: true,
        },
        attachPdf: false,
        emailSubject: name,
        customBodyIntro: 'Automated update',
        analyzedScript:
          sourceMode === AutomationSourceMode.SCRIPT_ASSISTED
            ? {
                summary: 'Collect daily summary',
                originalSnippetHash: 'hash-1',
                originalScript: '// safe script',
                mappedOperations: ['format_and_send_email'],
              }
            : null,
      },
    });

  it('lets Rushi (workspace owner) view all automations created by Kathan and Meera with creator info', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Daily Project Summary',
      AutomationSourceMode.SCRIPT_ASSISTED,
    );
    const meeraSummary = await projectSummaryService.createSummary(MEERA_ID, {
      title: 'Weekly AI Research Summary',
      description: 'AI summary for KanbanSync',
      workspaceId: WORKSPACE_RUSHI,
      summaryType: ProjectSummaryType.WEEKLY_ACTIVITY,
      includeSections: {
        overview: true,
        completedTasks: true,
        pendingTasks: true,
        overdueTasks: true,
        memberProductivity: true,
        teamActivity: true,
      },
      aiConfig: {
        enabled: true,
        includeExternalResearch: true,
        prompt: 'Summarize weekly trends',
      },
      scriptConfig: {
        enabled: false,
        language: 'javascript',
        code: '',
        inputConfig: {},
      },
      frequency: AutomationFrequency.WEEKLY,
      executionTime: '10:00',
      timezone: 'Asia/Kolkata',
    });

    // Rushi sees both Kathan's and Meera's automations on Manage Automations
    const ownerList = await automationsService.listWorkspaceAutomationsForOwner(
      RUSHI_ID,
      WORKSPACE_RUSHI,
    );
    expect(ownerList).toHaveLength(2);
    const byId = new Map(ownerList.map((a) => [a.id, a]));
    expect(byId.get(kathanAuto.id)?.user?.name).toBe('Kathan');
    expect(byId.get(kathanAuto.id)?.user?.email).toBe('kathan@kanbansync.io');
    expect(byId.get(meeraSummary.id)?.user?.name).toBe('Meera');
    expect(byId.get(meeraSummary.id)?.user?.email).toBe('meera@kanbansync.io');
  });

  it('blocks normal members and admins (non-owners) from accessing the owner-only management endpoint', async () => {
    await createMemberAutomation(KATHAN_ID, 'Daily Project Summary');

    await expect(
      automationsService.listWorkspaceAutomationsForOwner(
        KATHAN_ID,
        WORKSPACE_RUSHI,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      automationsService.listWorkspaceAutomationsForOwner(
        MEERA_ID,
        WORKSPACE_RUSHI,
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      automationsService.listWorkspaceAutomationsForOwner(
        ADMIN_ID,
        WORKSPACE_RUSHI,
      ),
    ).rejects.toThrow(ForbiddenException);

    // Owner of another workspace cannot access Rushi's workspace automations
    await expect(
      automationsService.listWorkspaceAutomationsForOwner(
        OUTSIDER_ID,
        WORKSPACE_RUSHI,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents an owner from accessing automations belonging to another workspace', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Daily Project Summary',
    );

    await expect(
      automationsService.getAutomationWithHistory(OUTSIDER_ID, kathanAuto.id),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      automationsService.updateAutomation(OUTSIDER_ID, kathanAuto.id, {
        name: 'Cross-workspace edit',
      }),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      automationsService.getAutomationWithHistory(
        RUSHI_ID,
        kathanAuto.id,
        WORKSPACE_OTHER,
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows Rushi to edit Kathan automation while keeping Kathan as creator and recording Rushi as updater', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Daily Project Summary',
    );

    // Rushi cannot move Kathan's automation out of the workspace
    await expect(
      automationsService.updateAutomation(RUSHI_ID, kathanAuto.id, {
        workspaceId: WORKSPACE_OTHER,
      }),
    ).rejects.toThrow(ForbiddenException);

    const updated = await automationsService.updateAutomation(
      RUSHI_ID,
      kathanAuto.id,
      {
        name: 'Daily Project Summary - Edited',
        description: 'Updated by workspace owner',
        executionTime: '11:30',
        actionConfig: { emailSubject: 'Updated Subject' },
      },
    );

    expect(updated.name).toBe('Daily Project Summary - Edited');
    expect(updated.executionTime).toBe('11:30');
    expect(updated.actionConfig.emailSubject).toBe('Updated Subject');
    expect(updated.actionConfig.analyzedScript?.originalScript).toBe(
      '// safe script',
    );

    // Original creator and workspace remain Kathan and KanbanSync
    expect(updated.userId).toBe(KATHAN_ID);
    expect(updated.createdBy).toBe(KATHAN_ID);
    expect(updated.user?.name).toBe('Kathan');
    expect(updated.workspaceId).toBe(WORKSPACE_RUSHI);

    // Rushi is tracked as last updater
    expect(updated.updatedBy).toBe(RUSHI_ID);
    expect(updated.updater?.name).toBe('Rushi');

    // AuditSubscriber also preserves createdBy and sets updatedBy
    const subscriber = new AuditSubscriber();
    const entity = new AutomationEntity();
    entity.userId = KATHAN_ID;
    entity.createdBy = KATHAN_ID;
    AuditContextService.run({ userId: RUSHI_ID }, () => {
      subscriber.beforeUpdate({
        entity,
        databaseEntity: {
          createdAt: new Date('2026-12-01T00:00:00Z'),
          createdBy: KATHAN_ID,
        },
        metadata: { target: AutomationEntity },
      } as any);
    });
    expect(entity.createdBy).toBe(KATHAN_ID);
    expect(entity.updatedBy).toBe(RUSHI_ID);
  });

  it('allows Rushi to pause and resume Kathan automation and prevents paused automations from running', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Daily Project Summary',
    );

    // Pause
    const paused = await automationsService.toggleAutomation(
      RUSHI_ID,
      kathanAuto.id,
      false,
    );
    expect(paused.isEnabled).toBe(false);
    expect(paused.nextRunAt).toBeNull();
    expect(paused.userId).toBe(KATHAN_ID);
    expect(paused.updatedBy).toBe(RUSHI_ID);

    // Even with a past nextRunAt, scheduler will not pick up or execute paused automations
    const row = automationStore.get(kathanAuto.id);
    automationStore.set(kathanAuto.id, {
      ...row,
      isEnabled: false,
      nextRunAt: new Date(Date.now() - 60_000),
    });
    const sweepRes = await schedulerService.sweepDueAutomations(new Date());
    expect(sweepRes).toEqual({ scanned: 0, enqueued: 0 });

    const execPending = await executionRepo.save(
      executionRepo.create({
        automationId: kathanAuto.id,
        triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
        status: AutomationExecutionStatus.PROCESSING,
      }),
    );
    const skippedRes = await schedulerService.processAutomationJob({
      automationId: kathanAuto.id,
      executionId: execPending.id,
      triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
      scheduledForIso: new Date().toISOString(),
    });
    expect(skippedRes).toEqual({
      skipped: true,
      reason: 'Automation disabled before execution',
    });

    // Resume
    const resumed = await automationsService.toggleAutomation(
      RUSHI_ID,
      kathanAuto.id,
      true,
    );
    expect(resumed.isEnabled).toBe(true);
    expect(resumed.nextRunAt).toBeInstanceOf(Date);
    expect(resumed.updatedBy).toBe(RUSHI_ID);

    // Manual execution works
    const runRes = await automationsService.triggerManualRun(
      RUSHI_ID,
      kathanAuto.id,
    );
    expect(runRes.status).toBe(AutomationExecutionStatus.SUCCESS);
  });

  it('allows Rushi to delete Kathan automation, blocks subsequent execution, and logs owner actions', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Daily Project Summary',
    );
    await automationsService.updateAutomation(RUSHI_ID, kathanAuto.id, {
      name: 'Renamed by Owner',
    });
    await automationsService.toggleAutomation(RUSHI_ID, kathanAuto.id, false);
    await automationsService.toggleAutomation(RUSHI_ID, kathanAuto.id, true);
    const delRes = await automationsService.deleteAutomation(
      RUSHI_ID,
      kathanAuto.id,
    );

    expect(delRes).toEqual({ deleted: true, id: kathanAuto.id });
    expect(automationStore.has(kathanAuto.id)).toBe(false);

    // Deleted automation cannot execute
    const afterDelete = await schedulerService.processAutomationJob({
      automationId: kathanAuto.id,
      executionId: 'stale-exec',
      triggerSource: AutomationExecutionTriggerSource.SCHEDULED,
      scheduledForIso: new Date().toISOString(),
    });
    expect(afterDelete).toEqual({
      skipped: true,
      reason: 'Automation deleted',
    });

    // Activity logs record creator and owner actions accurately
    expect(activityLogs.map((l) => [l.action, l.userId])).toEqual([
      [ActivityAction.AUTOMATION_CREATED, KATHAN_ID],
      [ActivityAction.AUTOMATION_UPDATED, RUSHI_ID],
      [ActivityAction.AUTOMATION_PAUSED, RUSHI_ID],
      [ActivityAction.AUTOMATION_RESUMED, RUSHI_ID],
      [ActivityAction.AUTOMATION_DELETED, RUSHI_ID],
    ]);
    expect(activityLogs[1].metadata.creatorId).toBe(KATHAN_ID);
    expect(activityLogs[1].metadata.isWorkspaceOwnerAction).toBe(true);
  });

  it('keeps existing personal automation listing isolated to the creator', async () => {
    const kathanAuto = await createMemberAutomation(
      KATHAN_ID,
      'Kathan Personal Automation',
    );
    const rushiAuto = await createMemberAutomation(
      RUSHI_ID,
      'Rushi Personal Automation',
    );

    const kathanPersonal = await automationsService.listUserAutomations(
      KATHAN_ID,
      WORKSPACE_RUSHI,
    );
    expect(kathanPersonal.map((a) => a.id)).toEqual([kathanAuto.id]);

    const rushiPersonal = await automationsService.listUserAutomations(
      RUSHI_ID,
      WORKSPACE_RUSHI,
    );
    expect(rushiPersonal.map((a) => a.id)).toEqual([rushiAuto.id]);
  });

  it('verifies AddAutomationAuditAndActivitySupport1760000000000 migration is non-destructive', async () => {
    const executedSql: string[] = [];
    const mockQueryRunner: any = {
      query: jest.fn(async (sql: string) => {
        executedSql.push(sql);
      }),
    };

    const migration = new AddAutomationAuditAndActivitySupport1760000000000();
    await migration.up(mockQueryRunner);
    const sql = executedSql.join('\n');

    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "created_by_id" uuid');
    expect(sql).toContain('ADD COLUMN IF NOT EXISTS "updated_by_id" uuid');
    expect(sql).toContain('SET "created_by_id" = "user_id"');
    expect(sql).toContain('ON DELETE SET NULL');
    expect(sql).toContain('AUTOMATION_CREATED');
    expect(sql).toContain('AUTOMATION_UPDATED');
    expect(sql).toContain('AUTOMATION_PAUSED');
    expect(sql).toContain('AUTOMATION_RESUMED');
    expect(sql).toContain('AUTOMATION_DELETED');
    expect(sql).not.toContain('DELETE FROM "automations"');
  });
});
