import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { UserEntity } from '../users/entities/user.entity';
import { WorkspaceEntity } from '../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../workspaces/entities/workspace-member.entity';
import { WorkspaceInvitationEntity } from '../workspaces/entities/workspace-invitation.entity';
import { BoardEntity } from '../boards/entities/board.entity';
import { BoardMemberEntity } from '../boards/entities/board-member.entity';
import { BoardViewPreferenceEntity } from '../boards/entities/board-view-preference.entity';
import { ColumnEntity } from '../columns/entities/column.entity';
import { TaskEntity } from '../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../tasks/entities/task-assignee.entity';
import { CommentEntity } from '../comments/entities/comment.entity';
import { ActivityLogEntity } from '../activity-logs/entities/activity-log.entity';
import { NotificationEntity } from '../notifications/entities/notification.entity';
import { ReportSnapshotEntity } from '../reports/entities/report-snapshot.entity';
import { AiConversationEntity } from '../ai-assistant/entities/ai-conversation.entity';
import { AiToolExecutionEntity } from '../ai-assistant/entities/ai-tool-execution.entity';
import { AutomationEntity } from '../automations/entities/automation.entity';
import { AutomationExecutionEntity } from '../automations/entities/automation-execution.entity';
import { CodebaseSnapshotEntity } from '../project-summary/entities/codebase-snapshot.entity';
import { CodebaseSnapshotFileEntity } from '../project-summary/entities/codebase-snapshot-file.entity';
import { AuditSubscriber } from '../common/audit/audit.subscriber';

export const allEntities = [
  UserEntity,
  WorkspaceEntity,
  WorkspaceMemberEntity,
  WorkspaceInvitationEntity,
  BoardEntity,
  BoardMemberEntity,
  BoardViewPreferenceEntity,
  ColumnEntity,
  TaskEntity,
  TaskAssigneeEntity,
  CommentEntity,
  ActivityLogEntity,
  NotificationEntity,
  ReportSnapshotEntity,
  AiConversationEntity,
  AiToolExecutionEntity,
  AutomationEntity,
  AutomationExecutionEntity,
  CodebaseSnapshotEntity,
  CodebaseSnapshotFileEntity,
];

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('database.host', 'localhost'),
        port: configService.get<number>('database.port', 5433),
        username: configService.get<string>('database.user', 'kanban_user'),
        password: configService.get<string>('database.password', 'kanban_secret_pass'),
        database: configService.get<string>('database.name', 'kanban_db'),
        entities: allEntities,
        subscribers: [AuditSubscriber],
        synchronize: configService.get<string>('nodeEnv') !== 'production',
        logging: configService.get<string>('nodeEnv') === 'development' ? ['error', 'warn'] : false,
        extra: {
          max: configService.get<number>('database.poolMax', 30),
          min: configService.get<number>('database.poolMin', 5),
          idleTimeoutMillis: 30000,
          connectionTimeoutMillis: 5000,
          statement_timeout: 10000,
        },
      }),
    }),
    TypeOrmModule.forFeature(allEntities),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}
