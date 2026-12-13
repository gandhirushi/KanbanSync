import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ReportsService } from './reports.service';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { ReportSnapshotEntity } from './entities/report-snapshot.entity';
import { RedisService } from '../redis/redis.service';
import { ReportPeriodType } from '../shared/enums/report-period-type.enum';
import { resolveReportPeriod } from './utils/report-period.util';

describe('ReportsService & Period Resolution', () => {
  let service: ReportsService;

  const createQbMock = (overrides: Record<string, any> = {}) => {
    const qb: any = {
      innerJoin: jest.fn().mockReturnThis(),
      leftJoin: jest.fn().mockReturnThis(),
      leftJoinAndSelect: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      groupBy: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      setParameters: jest.fn().mockReturnThis(),
      setParameter: jest.fn().mockReturnThis(),
      getRawMany: jest.fn().mockResolvedValue([]),
      getRawOne: jest.fn().mockResolvedValue({}),
      getMany: jest.fn().mockResolvedValue([]),
      ...overrides,
    };
    return qb;
  };

  let workspaceRepo: any;
  let memberRepo: any;
  let boardRepo: any;
  let columnRepo: any;
  let taskRepo: any;
  let taskAssigneeRepo: any;
  let activityRepo: any;
  let snapshotRepo: any;
  let redisService: any;

  beforeEach(async () => {
    workspaceRepo = { findOne: jest.fn() };
    memberRepo = { find: jest.fn().mockResolvedValue([]) };
    boardRepo = { findOne: jest.fn() };
    columnRepo = { createQueryBuilder: jest.fn() };
    taskRepo = { createQueryBuilder: jest.fn() };
    taskAssigneeRepo = { createQueryBuilder: jest.fn() };
    activityRepo = { createQueryBuilder: jest.fn() };
    snapshotRepo = {
      create: jest.fn((entity) => entity),
      save: jest.fn(async (entity) => ({
        id: 'snap-1',
        createdAt: new Date('2026-11-27T09:00:00.000Z'),
        updatedAt: new Date('2026-11-27T09:00:00.000Z'),
        ...entity,
      })),
      find: jest.fn().mockResolvedValue([]),
      findOne: jest.fn().mockResolvedValue(null),
    };
    redisService = {
      get: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportsService,
        { provide: getRepositoryToken(WorkspaceEntity), useValue: workspaceRepo },
        { provide: getRepositoryToken(WorkspaceMemberEntity), useValue: memberRepo },
        { provide: getRepositoryToken(BoardEntity), useValue: boardRepo },
        { provide: getRepositoryToken(ColumnEntity), useValue: columnRepo },
        { provide: getRepositoryToken(TaskEntity), useValue: taskRepo },
        { provide: getRepositoryToken(TaskAssigneeEntity), useValue: taskAssigneeRepo },
        { provide: getRepositoryToken(ActivityLogEntity), useValue: activityRepo },
        { provide: getRepositoryToken(ReportSnapshotEntity), useValue: snapshotRepo },
        { provide: DataSource, useValue: {} },
        { provide: RedisService, useValue: redisService },
        {
          provide: ConfigService,
          useValue: { get: jest.fn().mockReturnValue('America/New_York') },
        },
      ],
    }).compile();

    service = module.get<ReportsService>(ReportsService);
  });

  describe('resolveReportPeriod', () => {
    it('resolves DAILY, WEEKLY, and MONTHLY windows in configured timezone', () => {
      const daily = resolveReportPeriod({
        period: ReportPeriodType.DAILY,
        referenceDate: '2026-11-25',
        timeZone: 'America/New_York',
        now: new Date('2026-11-25T15:00:00Z'),
      });
      expect(daily.key).toBe('2026-11-25');
      expect(daily.bucketDates).toEqual(['2026-11-25']);
      expect(daily.isClosed).toBe(false);

      const weekly = resolveReportPeriod({
        period: ReportPeriodType.WEEKLY,
        referenceDate: '2026-11-25',
        timeZone: 'UTC',
        now: new Date('2026-12-05T00:00:00Z'),
      });
      expect(weekly.bucketDates).toHaveLength(7);
      expect(weekly.bucketDates[0]).toBe('2026-11-23');
      expect(weekly.bucketDates[6]).toBe('2026-11-29');
      expect(weekly.isClosed).toBe(true);

      const monthly = resolveReportPeriod({
        period: ReportPeriodType.MONTHLY,
        referenceDate: '2026-11-10',
        timeZone: 'UTC',
        now: new Date('2026-12-05T00:00:00Z'),
      });
      expect(monthly.key).toBe('2026-11');
      expect(monthly.bucketDates).toHaveLength(30);
      expect(monthly.isClosed).toBe(true);
    });

    it('rejects invalid CUSTOM ranges', () => {
      expect(() =>
        resolveReportPeriod({
          period: ReportPeriodType.CUSTOM,
          startDate: '2026-11-20',
          endDate: '2026-11-10',
        }),
      ).toThrow(BadRequestException);
    });
  });

  describe('getReport & live SQL aggregation', () => {
    it('returns cached report from Redis when present and forceRefresh is not set', async () => {
      const cachedPayload: any = {
        schemaVersion: 2,
        workspace: { id: 'ws-1', name: 'Acme', slug: 'acme', description: null },
        period: {
          type: ReportPeriodType.DAILY,
          key: '2020-01-15',
          label: 'Jan 15, 2020',
          startDate: '2020-01-15T05:00:00.000Z',
          endDate: '2020-01-16T05:00:00.000Z',
          timeZone: 'America/New_York',
        },
        generatedAt: '2020-01-16T06:00:00.000Z',
        taskStatistics: { totalTasks: 10, completedTasks: 8 },
      };

      redisService.get.mockResolvedValue(JSON.stringify(cachedPayload));

      const result = await service.getReport('ws-1', {
        period: ReportPeriodType.DAILY,
        referenceDate: '2020-01-15',
      });

      expect(result.taskStatistics.totalTasks).toBe(10);
      expect(taskRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when workspace does not exist', async () => {
      workspaceRepo.findOne.mockResolvedValue(null);

      await expect(
        service.getReport('missing-ws', {
          period: ReportPeriodType.DAILY,
          referenceDate: '2026-11-25',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws NotFoundException when boardId does not belong to workspace', async () => {
      workspaceRepo.findOne.mockResolvedValue({
        id: 'ws-1',
        name: 'Acme',
        slug: 'acme',
      });
      boardRepo.findOne.mockResolvedValue(null);

      await expect(
        service.getReport('ws-1', {
          period: ReportPeriodType.DAILY,
          boardId: 'missing-board',
          referenceDate: '2099-01-01',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('computes SQL aggregations cleanly for active workspaces', async () => {
      workspaceRepo.findOne.mockResolvedValue({
        id: 'ws-1',
        name: 'Acme Engineering',
        slug: 'acme',
        description: null,
      });

      columnRepo.createQueryBuilder.mockReturnValue(
        createQbMock({
          getRawMany: jest.fn().mockResolvedValue([
            { id: 'col-1', boardId: 'b-1', title: 'Backlog', position: 1000 },
            { id: 'col-2', boardId: 'b-1', title: 'In Progress', position: 2000 },
            { id: 'col-3', boardId: 'b-1', title: 'Done', position: 3000 },
          ]),
        }),
      );

      taskRepo.createQueryBuilder
        .mockReturnValueOnce(
          createQbMock({
            getRawOne: jest.fn().mockResolvedValue({
              totalTasks: '12',
              completedTasks: '9',
              pendingTasks: '1',
              inProgressTasks: '2',
              overdueTasks: '1',
              newlyCreatedTasks: '4',
              completedOnTimeTasks: '7',
              completedLateTasks: '2',
              carriedForwardTasksCount: '2',
            }),
          }),
        )
        .mockReturnValueOnce(
          createQbMock({
            getRawOne: jest.fn().mockResolvedValue({
              avgHours: '14.5',
              sampleSize: '5',
            }),
          }),
        )
        .mockReturnValue(
          createQbMock({
            getRawMany: jest.fn().mockResolvedValue([]),
          }),
        );

      activityRepo.createQueryBuilder
        .mockReturnValueOnce(
          createQbMock({
            getRawOne: jest.fn().mockResolvedValue({
              totalActivitiesCount: '15',
              tasksCreatedCount: '4',
              tasksMovedCount: '7',
              assignmentsCount: '2',
              commentsCount: '2',
              completedTransitionsCount: '5',
              completedInPeriod: '5',
              reopenedTasksCount: '1',
            }),
          }),
        )
        .mockReturnValue(
          createQbMock({
            getRawMany: jest.fn().mockResolvedValue([]),
            getMany: jest.fn().mockResolvedValue([]),
          }),
        );

      memberRepo.find.mockResolvedValue([
        {
          userId: 'u-1',
          role: 'OWNER',
          user: { id: 'u-1', name: 'Alice', email: 'alice@kanban.dev', avatarUrl: null },
        },
      ]);

      taskAssigneeRepo.createQueryBuilder.mockReturnValue(
        createQbMock({
          getRawMany: jest.fn().mockResolvedValue([
            {
              userId: 'u-1',
              assignedCount: '8',
              completedCount: '6',
              inProgressCount: '2',
              pendingCount: '0',
              overdueCount: '1',
            },
          ]),
        }),
      );

      const report = await service.getReport('ws-1', {
        period: ReportPeriodType.DAILY,
        referenceDate: '2099-01-01',
      });

      expect(report.taskStatistics.totalTasks).toBe(12);
      expect(report.taskStatistics.completedTasks).toBe(9);
      expect(report.productivityAnalytics.completionPercentage).toBe(75);
      expect(report.productivityAnalytics.completedOnTimeTasks).toBe(7);
      expect(report.productivityAnalytics.completedLateTasks).toBe(2);
      expect(report.productivityAnalytics.averageCompletionTimeHours).toBe(14.5);
      expect(report.activitySummary.reopenedTasksCount).toBe(1);
      expect(report.taskStatistics.memberTaskCounts[0].completionRate).toBe(75);
      expect(report.observations.length).toBeGreaterThan(0);
      expect(redisService.set).toHaveBeenCalled();
    });
  });

  describe('report snapshots', () => {
    it('creates a snapshot using fresh report data and stores it in JSON', async () => {
      const mockReport: any = {
        workspace: { id: 'ws-1', name: 'Acme', slug: 'acme', description: null },
        period: {
          type: ReportPeriodType.WEEKLY,
          key: '2026-W48',
          label: 'Nov 23 – Nov 29, 2026',
          startDate: '2026-11-23T00:00:00.000Z',
          endDate: '2026-11-30T00:00:00.000Z',
          timeZone: 'UTC',
        },
        generatedAt: '2026-11-27T09:00:00.000Z',
        taskStatistics: { totalTasks: 5, completedTasks: 3 },
      };

      const getReportSpy = jest
        .spyOn(service, 'getReport')
        .mockResolvedValue(mockReport);

      const saved = await service.createSnapshot('ws-1', {
        period: ReportPeriodType.WEEKLY,
        boardId: 'board-1',
        referenceDate: '2026-11-27',
        name: 'Sprint Review',
      });

      expect(getReportSpy).toHaveBeenCalledWith(
        'ws-1',
        {
          period: ReportPeriodType.WEEKLY,
          boardId: 'board-1',
          referenceDate: '2026-11-27',
          startDate: undefined,
          endDate: undefined,
        },
        { forceRefresh: true },
      );
      expect(snapshotRepo.create).toHaveBeenCalledWith({
        workspaceId: 'ws-1',
        boardId: 'board-1',
        name: 'Sprint Review',
        data: mockReport,
      });
      expect(snapshotRepo.save).toHaveBeenCalledTimes(1);
      expect(saved.id).toBe('snap-1');
      expect(saved.data).toEqual(mockReport);
    });

    it('lists snapshots ordered newest first with optional boardId filter', async () => {
      const items = [
        {
          id: 'snap-2',
          workspaceId: 'ws-1',
          boardId: 'board-1',
          name: 'Later',
          createdAt: new Date('2026-11-27T10:00:00.000Z'),
        },
      ];
      snapshotRepo.find.mockResolvedValue(items);

      const result = await service.listSnapshots('ws-1', 'board-1');

      expect(snapshotRepo.find).toHaveBeenCalledWith({
        where: { workspaceId: 'ws-1', boardId: 'board-1' },
        select: ['id', 'workspaceId', 'boardId', 'name', 'createdAt'],
        order: { createdAt: 'DESC' },
      });
      expect(result).toEqual(items);
    });

    it('opens a saved snapshot returning stored data without recalculating report', async () => {
      const storedSnapshot = {
        id: 'snap-1',
        workspaceId: 'ws-1',
        boardId: null,
        name: 'Q4 Baseline',
        data: {
          taskStatistics: { totalTasks: 42, completedTasks: 20 },
        },
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
      };
      snapshotRepo.findOne.mockResolvedValue(storedSnapshot);
      const getReportSpy = jest.spyOn(service, 'getReport');

      const result = await service.getSnapshotById('ws-1', 'snap-1');

      expect(snapshotRepo.findOne).toHaveBeenCalledWith({
        where: { id: 'snap-1', workspaceId: 'ws-1' },
      });
      expect(getReportSpy).not.toHaveBeenCalled();
      expect(result).toBe(storedSnapshot);
    });

    it('throws NotFoundException when snapshot does not exist in workspace', async () => {
      snapshotRepo.findOne.mockResolvedValue(null);

      await expect(
        service.getSnapshotById('ws-1', 'missing-snap'),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
