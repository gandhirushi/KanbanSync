import { Test, TestingModule } from '@nestjs/testing';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';
import { WorkspaceRolesGuard } from './guards/workspace-roles.guard';

describe('WorkspacesController (Unit Tests)', () => {
  let controller: WorkspacesController;
  let service: any;

  const mockUserId = 'user-123-uuid';
  const mockWorkspaceId = '87654321-4321-4321-4321-210987654321';
  const mockWorkspace = {
    id: mockWorkspaceId,
    name: 'Dev Workspace',
    slug: 'dev-workspace',
    ownerId: mockUserId,
    members: [],
  };

  beforeEach(async () => {
    service = {
      create: jest.fn().mockResolvedValue(mockWorkspace),
      findAllForUser: jest.fn().mockResolvedValue([mockWorkspace]),
      findById: jest.fn().mockResolvedValue(mockWorkspace),
      findBySlug: jest.fn().mockResolvedValue(mockWorkspace),
      getMembers: jest.fn().mockResolvedValue([]),
      searchAvailableUsers: jest.fn().mockResolvedValue([]),
      addMembers: jest.fn().mockResolvedValue({ added: [], skipped: [] }),
      updateMemberRole: jest.fn().mockResolvedValue({ id: 'mem-1', role: WorkspaceRole.ADMIN }),
      removeMember: jest.fn().mockResolvedValue(undefined),
      transferOwnership: jest.fn().mockResolvedValue(mockWorkspace),
      update: jest.fn().mockResolvedValue(mockWorkspace),
      delete: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkspacesController],
      providers: [
        { provide: WorkspacesService, useValue: service },
      ],
    })
      .overrideGuard(WorkspaceRolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    controller = module.get<WorkspacesController>(WorkspacesController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should call service.create with current user id', async () => {
    const dto = { name: 'Dev Workspace', description: 'desc' };
    const result = await controller.create(mockUserId, dto);
    expect(service.create).toHaveBeenCalledWith(mockUserId, dto);
    expect(result).toBe(mockWorkspace);
  });

  it('should call service.findAllForUser with current user id', async () => {
    const result = await controller.findAll(mockUserId);
    expect(service.findAllForUser).toHaveBeenCalledWith(mockUserId);
    expect(result).toEqual([mockWorkspace]);
  });

  it('should call findById when UUID identifier is provided', async () => {
    await controller.findOne(mockUserId, mockWorkspaceId);
    expect(service.findById).toHaveBeenCalledWith(mockWorkspaceId, mockUserId);
  });

  it('should call findBySlug when slug identifier is provided', async () => {
    await controller.findOne(mockUserId, 'dev-workspace');
    expect(service.findBySlug).toHaveBeenCalledWith('dev-workspace', mockUserId);
  });

  it('should call getMembers with workspaceId and userId', async () => {
    await controller.getMembers(mockUserId, mockWorkspaceId);
    expect(service.getMembers).toHaveBeenCalledWith(mockWorkspaceId, mockUserId);
  });

  it('should call searchAvailableUsers with search query', async () => {
    await controller.searchAvailableUsers(mockUserId, mockWorkspaceId, 'alice');
    expect(service.searchAvailableUsers).toHaveBeenCalledWith(mockWorkspaceId, mockUserId, 'alice');
  });

  it('should call addMembers with DTO and current userId', async () => {
    const dto = { userIds: ['user-2'], role: WorkspaceRole.MEMBER };
    await controller.addMembers(mockUserId, mockWorkspaceId, dto);
    expect(service.addMembers).toHaveBeenCalledWith(mockWorkspaceId, mockUserId, dto);
  });

  it('should call updateMemberRole with role and current userId', async () => {
    const dto = { role: WorkspaceRole.ADMIN };
    await controller.updateMemberRole(mockUserId, mockWorkspaceId, 'user-2', dto);
    expect(service.updateMemberRole).toHaveBeenCalledWith(
      mockWorkspaceId,
      'user-2',
      WorkspaceRole.ADMIN,
      mockUserId,
    );
  });

  it('should call removeMember and return success message', async () => {
    const result = await controller.removeMember(mockUserId, mockWorkspaceId, 'user-2');
    expect(service.removeMember).toHaveBeenCalledWith(mockWorkspaceId, 'user-2', mockUserId);
    expect(result).toEqual({ message: 'Member removed successfully' });
  });

  it('should call transferOwnership with DTO and current userId', async () => {
    const dto = { newOwnerId: 'user-2' };
    await controller.transferOwnership(mockUserId, mockWorkspaceId, dto);
    expect(service.transferOwnership).toHaveBeenCalledWith(mockWorkspaceId, mockUserId, dto);
  });

  it('should call delete and return success message', async () => {
    const result = await controller.delete(mockUserId, mockWorkspaceId);
    expect(service.delete).toHaveBeenCalledWith(mockWorkspaceId, mockUserId);
    expect(result).toEqual({ message: 'Workspace deleted successfully' });
  });
});
