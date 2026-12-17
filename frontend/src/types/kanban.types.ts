export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';
export type WorkspaceInvitationStatus = 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
export type BoardRole = 'ADMIN' | 'MEMBER' | 'VIEWER';
export type BoardViewType = 'KANBAN' | 'LIST' | 'TABLE' | 'CALENDAR';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface TaskLabel {
  id: string;
  name: string;
  color: string;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  bio?: string | null;
  createdAt: string;
}

export interface AuditFields {
  createdAt: string;
  updatedAt: string;
  createdBy?: string | null;
  updatedBy?: string | null;
}

export interface WorkspaceMember extends Partial<AuditFields> {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
  user: User;
}

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  invitedByUserId: string;
  invitedEmail: string;
  role: WorkspaceRole;
  status: WorkspaceInvitationStatus;
  personalMessage: string | null;
  expiresAt: string;
  acceptedAt: string | null;
  acceptedByUserId: string | null;
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
  invitedBy?: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string | null;
  } | null;
  acceptedBy?: {
    id: string;
    name: string;
    email: string;
  } | null;
}

export interface WorkspaceInvitationPreview {
  id: string;
  workspaceId: string;
  workspaceName: string;
  workspaceSlug: string;
  invitedEmail: string;
  role: WorkspaceRole;
  status: WorkspaceInvitationStatus;
  personalMessage: string | null;
  expiresAt: string;
  isExpired: boolean;
  isValid: boolean;
  inviter: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  } | null;
}

export interface AcceptWorkspaceInvitationResponse {
  workspace: {
    id: string;
    name: string;
    slug: string;
  };
  role: WorkspaceRole;
  alreadyMember: boolean;
  message: string;
}

export interface WorkspaceRepositoryConfig {
  localPath: string;
  label?: string | null;
  branch?: string | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface Workspace extends AuditFields {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  repositoryConfig?: WorkspaceRepositoryConfig | null;
  ownerId: string;
  owner?: User;
  members: WorkspaceMember[];
  boards?: Board[];
  userRole?: WorkspaceRole;
}

export interface BoardMember extends Partial<AuditFields> {
  id: string;
  boardId: string;
  userId: string;
  role: BoardRole;
  joinedAt: string;
  user: User;
}

export interface TaskAssignee {
  taskId: string;
  userId: string;
  user: User;
  assignedAt: string;
}

export interface MentionedUser {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string | null;
}

export interface Comment extends AuditFields {
  id: string;
  taskId: string;
  authorId: string;
  author: User;
  content: string;
  mentionedUserIds?: string[];
  mentionedUsers?: MentionedUser[];
}

export interface Task extends AuditFields {
  id: string;
  boardId: string;
  board?: Board;
  columnId: string;
  title: string;
  description?: string | null;
  position: number;
  priority: TaskPriority;
  dueDate?: string | null;
  createdById?: string | null;
  creator?: User | null;
  updater?: User | null;
  version: number;
  isArchived: boolean;
  assignees: TaskAssignee[];
  labels?: TaskLabel[];
  comments?: Comment[];
}

export interface Column extends AuditFields {
  id: string;
  boardId: string;
  title: string;
  position: number;
  color?: string | null;
  isArchived: boolean;
  tasks: Task[];
}

export interface Board extends AuditFields {
  id: string;
  workspaceId: string;
  title: string;
  description?: string | null;
  isArchived: boolean;
  createdById?: string | null;
  creator?: User | null;
  updater?: User | null;
  workspace?: Workspace;
  members: BoardMember[];
  columns: Column[];
  preferredView?: BoardViewType;
}

export interface PresenceUser {
  id: string;
  name: string;
  avatarUrl?: string | null;
  lastActive: number;
}

export interface ActivityLog {
  id: string;
  boardId?: string;
  taskId?: string;
  userId: string;
  user: User;
  action: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

export interface NotificationMetadata {
  taskId?: string;
  taskTitle?: string;
  boardId?: string;
  workspaceId?: string;
  dueDate?: string;
  dueDateKey?: string;
  scenario?: 'ASSIGNED' | 'UNASSIGNED';
  [key: string]: any;
}

export interface Notification {
  id: string;
  userId: string;
  actorId?: string | null;
  actor?: User | null;
  type: string;
  title: string;
  message: string;
  link?: string | null;
  metadata?: NotificationMetadata | null;
  isRead: boolean;
  createdAt: string;
}
