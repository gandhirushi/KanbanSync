import { DataSource, DataSourceOptions } from 'typeorm';
import * as dotenv from 'dotenv';
import * as path from 'path';

// Load .env from backend directory or root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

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

export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: parseInt(process.env.POSTGRES_PORT || '5433', 10),
  username: process.env.POSTGRES_USER || 'kanban_user',
  password: process.env.POSTGRES_PASSWORD || 'kanban_secret_pass',
  database: process.env.POSTGRES_DB || 'kanban_db',
  entities: [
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
  ],
  migrations: [path.join(__dirname, 'migrations/*{.ts,.js}')],
  subscribers: [AuditSubscriber],
  synchronize: process.env.NODE_ENV !== 'production', // true for rapid dev schema sync, false in prod
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : false,
  extra: {
    max: parseInt(process.env.POSTGRES_POOL_MAX || '30', 10),
    min: parseInt(process.env.POSTGRES_POOL_MIN || '5', 10),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
  },
};

const AppDataSource = new DataSource(dataSourceOptions);
export default AppDataSource;
