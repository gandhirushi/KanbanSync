import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { BoardsService } from './boards.service';
import { BoardViewType } from '../shared/enums/board-view-type.enum';

describe('BoardsService - View Preferences', () => {
  let service: BoardsService;
  let boardRepo: any;
  let boardMemberRepo: any;
  let boardViewPrefRepo: any;
  let columnRepo: any;
  let workspaceMemberRepo: any;

  const mockBoard = {
    id: 'board-1',
    workspaceId: 'ws-1',
    title: 'Product Roadmap',
    members: [{ userId: 'user-1', role: 'ADMIN' }],
    columns: [],
  };

  beforeEach(() => {
    boardRepo = {
      findOne: jest.fn(),
    };
    boardMemberRepo = {
      findOne: jest.fn(),
    };
    boardViewPrefRepo = {
      findOne: jest.fn(),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (data: any) => data),
    };
    columnRepo = {};
    workspaceMemberRepo = {
      findOne: jest.fn(),
    };

    service = new BoardsService(
      boardRepo,
      boardMemberRepo,
      boardViewPrefRepo,
      columnRepo,
      workspaceMemberRepo,
    );
  });

  it('defaults preferredView to KANBAN when no preference exists', async () => {
    boardRepo.findOne.mockResolvedValue({ ...mockBoard });
    workspaceMemberRepo.findOne.mockResolvedValue({ workspaceId: 'ws-1', userId: 'user-1' });
    boardViewPrefRepo.findOne.mockResolvedValue(null);

    const result: any = await service.findById('board-1', 'user-1');
    expect(result.preferredView).toBe(BoardViewType.KANBAN);
  });

  it('returns saved preferredView for the requesting user', async () => {
    boardRepo.findOne.mockResolvedValue({ ...mockBoard });
    workspaceMemberRepo.findOne.mockResolvedValue({ workspaceId: 'ws-1', userId: 'user-1' });
    boardViewPrefRepo.findOne.mockResolvedValue({
      boardId: 'board-1',
      userId: 'user-1',
      viewType: BoardViewType.TABLE,
    });

    const result: any = await service.findById('board-1', 'user-1');
    expect(result.preferredView).toBe(BoardViewType.TABLE);
  });

  it('creates a new per-user per-board preference when none exists', async () => {
    boardRepo.findOne.mockResolvedValue({ ...mockBoard });
    workspaceMemberRepo.findOne.mockResolvedValue({ workspaceId: 'ws-1', userId: 'user-2' });
    boardViewPrefRepo.findOne.mockResolvedValue(null);

    const result = await service.updateViewPreference('board-1', 'user-2', BoardViewType.LIST);
    expect(result).toEqual({ boardId: 'board-1', viewType: BoardViewType.LIST });
    expect(boardViewPrefRepo.create).toHaveBeenCalledWith({
      boardId: 'board-1',
      userId: 'user-2',
      viewType: BoardViewType.LIST,
    });
    expect(boardViewPrefRepo.save).toHaveBeenCalled();
  });

  it('updates an existing preference in place without creating duplicates', async () => {
    const existing = { id: 'pref-1', boardId: 'board-1', userId: 'user-1', viewType: BoardViewType.LIST };
    boardRepo.findOne.mockResolvedValue({ ...mockBoard });
    workspaceMemberRepo.findOne.mockResolvedValue({ workspaceId: 'ws-1', userId: 'user-1' });
    boardViewPrefRepo.findOne.mockResolvedValue(existing);

    const result = await service.updateViewPreference('board-1', 'user-1', BoardViewType.TABLE);
    expect(result).toEqual({ boardId: 'board-1', viewType: BoardViewType.TABLE });
    expect(existing.viewType).toBe(BoardViewType.TABLE);
    expect(boardViewPrefRepo.save).toHaveBeenCalledWith(existing);
  });

  it('allows setting and persisting CALENDAR as preferredView', async () => {
    boardRepo.findOne.mockResolvedValue({ ...mockBoard });
    workspaceMemberRepo.findOne.mockResolvedValue({ workspaceId: 'ws-1', userId: 'user-1' });
    boardViewPrefRepo.findOne.mockResolvedValue(null);

    const result = await service.updateViewPreference('board-1', 'user-1', BoardViewType.CALENDAR);
    expect(result).toEqual({ boardId: 'board-1', viewType: BoardViewType.CALENDAR });
    expect(boardViewPrefRepo.create).toHaveBeenCalledWith({
      boardId: 'board-1',
      userId: 'user-1',
      viewType: BoardViewType.CALENDAR,
    });
  });

  it('rejects view preference update if user does not have board or workspace access', async () => {
    boardRepo.findOne.mockResolvedValue({ ...mockBoard, members: [] });
    workspaceMemberRepo.findOne.mockResolvedValue(null);

    await expect(
      service.updateViewPreference('board-1', 'outsider-user', BoardViewType.TABLE),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws NotFoundException when board does not exist', async () => {
    boardRepo.findOne.mockResolvedValue(null);

    await expect(
      service.updateViewPreference('missing-board', 'user-1', BoardViewType.LIST),
    ).rejects.toThrow(NotFoundException);
  });

  describe('assertBoardAccess', () => {
    it('succeeds and returns board when user is direct board member', async () => {
      boardRepo.findOne.mockResolvedValue({ id: 'board-1', workspaceId: 'ws-1' });
      boardMemberRepo.findOne.mockResolvedValue({ id: 'bm-1', userId: 'user-1' });

      const result = await service.assertBoardAccess('board-1', 'user-1');
      expect(result.id).toBe('board-1');
      expect(boardMemberRepo.findOne).toHaveBeenCalledWith({
        where: { boardId: 'board-1', userId: 'user-1' },
      });
    });

    it('succeeds and returns board when user is workspace member', async () => {
      boardRepo.findOne.mockResolvedValue({ id: 'board-1', workspaceId: 'ws-1' });
      boardMemberRepo.findOne.mockResolvedValue(null);
      workspaceMemberRepo.findOne.mockResolvedValue({ id: 'wm-1', userId: 'user-2' });

      const result = await service.assertBoardAccess('board-1', 'user-2');
      expect(result.id).toBe('board-1');
      expect(workspaceMemberRepo.findOne).toHaveBeenCalledWith({
        where: { workspaceId: 'ws-1', userId: 'user-2' },
      });
    });

    it('throws ForbiddenException when user is neither board nor workspace member', async () => {
      boardRepo.findOne.mockResolvedValue({ id: 'board-1', workspaceId: 'ws-1' });
      boardMemberRepo.findOne.mockResolvedValue(null);
      workspaceMemberRepo.findOne.mockResolvedValue(null);

      await expect(service.assertBoardAccess('board-1', 'outsider')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('throws NotFoundException when board does not exist', async () => {
      boardRepo.findOne.mockResolvedValue(null);

      await expect(service.assertBoardAccess('missing-board', 'user-1')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns cached board immediately on cache hit without database queries', async () => {
      const mockRedis = {
        get: jest.fn().mockResolvedValue(
          JSON.stringify({
            hasAccess: true,
            board: { id: 'board-cached', workspaceId: 'ws-cached', title: 'Cached Board' },
          }),
        ),
        set: jest.fn(),
        del: jest.fn(),
      };

      const cachedService = new BoardsService(
        boardRepo,
        boardMemberRepo,
        boardViewPrefRepo,
        columnRepo,
        workspaceMemberRepo,
        mockRedis as any,
      );

      const result = await cachedService.assertBoardAccess('board-cached', 'user-1');
      expect(result.id).toBe('board-cached');
      expect(result.title).toBe('Cached Board');
      // DB must NOT be hit!
      expect(boardRepo.findOne).not.toHaveBeenCalled();
      expect(boardMemberRepo.findOne).not.toHaveBeenCalled();
    });

    it('populates Redis cache on cache miss when access is verified', async () => {
      const mockRedis = {
        get: jest.fn().mockResolvedValue(null),
        set: jest.fn().mockResolvedValue('OK'),
        del: jest.fn(),
      };

      const cachedService = new BoardsService(
        boardRepo,
        boardMemberRepo,
        boardViewPrefRepo,
        columnRepo,
        workspaceMemberRepo,
        mockRedis as any,
      );

      boardRepo.findOne.mockResolvedValue({ id: 'board-miss', workspaceId: 'ws-miss', title: 'DB Board' });
      boardMemberRepo.findOne.mockResolvedValue({ id: 'bm-1', userId: 'user-1' });

      const result = await cachedService.assertBoardAccess('board-miss', 'user-1');
      expect(result.id).toBe('board-miss');
      expect(mockRedis.set).toHaveBeenCalledWith(
        'cache:board_access:board-miss:user-1',
        expect.stringContaining('DB Board'),
        60,
      );
    });
  });

  describe('assertWorkspaceAccess', () => {
    it('returns true when user is a workspace member', async () => {
      workspaceMemberRepo.findOne.mockResolvedValue({ id: 'wm-1', workspaceId: 'ws-1', userId: 'user-1' });

      const hasAccess = await service.assertWorkspaceAccess('ws-1', 'user-1');
      expect(hasAccess).toBe(true);
      expect(workspaceMemberRepo.findOne).toHaveBeenCalledWith({
        where: { workspaceId: 'ws-1', userId: 'user-1' },
      });
    });

    it('returns false when user is not a workspace member', async () => {
      workspaceMemberRepo.findOne.mockResolvedValue(null);

      const hasAccess = await service.assertWorkspaceAccess('ws-1', 'outsider');
      expect(hasAccess).toBe(false);
    });
  });
});
