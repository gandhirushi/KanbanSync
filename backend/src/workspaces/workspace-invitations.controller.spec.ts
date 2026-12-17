import { Test, TestingModule } from '@nestjs/testing';
import {
  WorkspaceInvitationsController,
  InvitationsController,
} from './workspace-invitations.controller';
import { WorkspaceInvitationsService } from './workspace-invitations.service';
import { WorkspaceRolesGuard } from './guards/workspace-roles.guard';
import { WorkspaceRole } from '../shared/enums/workspace-role.enum';

describe('WorkspaceInvitationsController & InvitationsController (Unit Tests)', () => {
  let wsController: WorkspaceInvitationsController;
  let publicController: InvitationsController;
  let service: any;

  const userId = 'user-uuid';
  const workspaceId = 'ws-uuid';
  const invitationId = 'inv-uuid';

  beforeEach(async () => {
    service = {
      createInvitation: jest.fn().mockResolvedValue({ invitation: { id: invitationId }, emailSent: true, simulated: false }),
      listInvitations: jest.fn().mockResolvedValue([]),
      resendInvitation: jest.fn().mockResolvedValue({ invitation: { id: invitationId }, emailSent: true, simulated: false }),
      revokeInvitation: jest.fn().mockResolvedValue({ id: invitationId, status: 'REVOKED' }),
      previewInvitation: jest.fn().mockResolvedValue({ id: invitationId, isValid: true }),
      acceptInvitation: jest.fn().mockResolvedValue({ workspace: { id: workspaceId, slug: 'ws' }, role: WorkspaceRole.MEMBER }),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [WorkspaceInvitationsController, InvitationsController],
      providers: [{ provide: WorkspaceInvitationsService, useValue: service }],
    })
      .overrideGuard(WorkspaceRolesGuard)
      .useValue({ canActivate: () => true })
      .compile();

    wsController = module.get<WorkspaceInvitationsController>(
      WorkspaceInvitationsController,
    );
    publicController = module.get<InvitationsController>(InvitationsController);
  });

  it('delegates createInvitation', async () => {
    const dto = { email: 'kathan@company.com', role: WorkspaceRole.MEMBER };
    await wsController.createInvitation(userId, workspaceId, dto);
    expect(service.createInvitation).toHaveBeenCalledWith(workspaceId, userId, dto);
  });

  it('delegates listInvitations', async () => {
    await wsController.listInvitations(userId, workspaceId);
    expect(service.listInvitations).toHaveBeenCalledWith(workspaceId, userId);
  });

  it('delegates resendInvitation', async () => {
    await wsController.resendInvitation(userId, workspaceId, invitationId);
    expect(service.resendInvitation).toHaveBeenCalledWith(workspaceId, invitationId, userId);
  });

  it('delegates revokeInvitation', async () => {
    await wsController.revokeInvitation(userId, workspaceId, invitationId);
    expect(service.revokeInvitation).toHaveBeenCalledWith(workspaceId, invitationId, userId);
  });

  it('delegates previewInvitation', async () => {
    await publicController.previewInvitation('token-abc');
    expect(service.previewInvitation).toHaveBeenCalledWith('token-abc');
  });

  it('delegates acceptInvitation', async () => {
    await publicController.acceptInvitation(userId, { token: 'token-abc' });
    expect(service.acceptInvitation).toHaveBeenCalledWith('token-abc', userId);
  });
});
