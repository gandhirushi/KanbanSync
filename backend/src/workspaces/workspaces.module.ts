import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { WorkspaceEntity } from './entities/workspace.entity';
import { WorkspaceMemberEntity } from './entities/workspace-member.entity';
import { WorkspaceInvitationEntity } from './entities/workspace-invitation.entity';
import { UserEntity } from '../users/entities/user.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { WorkspacesService } from './workspaces.service';
import { WorkspacesController } from './workspaces.controller';
import { WorkspaceInvitationsService } from './workspace-invitations.service';
import {
  WorkspaceInvitationsController,
  InvitationsController,
} from './workspace-invitations.controller';
import { WorkspaceRolesGuard } from './guards/workspace-roles.guard';
import { ActivityLogsModule } from '../activity-logs/activity-logs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { MailModule } from '../mail/mail.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WorkspaceEntity,
      WorkspaceMemberEntity,
      WorkspaceInvitationEntity,
      UserEntity,
      BoardMemberEntity,
      BoardEntity,
    ]),
    ActivityLogsModule,
    NotificationsModule,
    MailModule,
  ],
  controllers: [
    WorkspacesController,
    WorkspaceInvitationsController,
    InvitationsController,
  ],
  providers: [
    WorkspacesService,
    WorkspaceInvitationsService,
    WorkspaceRolesGuard,
  ],
  exports: [
    WorkspacesService,
    WorkspaceInvitationsService,
    WorkspaceRolesGuard,
  ],
})
export class WorkspacesModule {}
