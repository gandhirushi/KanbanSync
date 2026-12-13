import * as bcrypt from 'bcrypt';
import AppDataSource from '../data-source';
import { UserEntity } from '../../users/entities/user.entity';
import { WorkspaceEntity } from '../../workspaces/entities/workspace.entity';
import { WorkspaceMemberEntity } from '../../workspaces/entities/workspace-member.entity';
import { BoardEntity } from '../../boards/entities/board.entity';
import { BoardMemberEntity } from '../../boards/entities/board-member.entity';
import { ColumnEntity } from '../../columns/entities/column.entity';
import { TaskEntity } from '../../tasks/entities/task.entity';
import { TaskAssigneeEntity } from '../../tasks/entities/task-assignee.entity';
import { CommentEntity } from '../../comments/entities/comment.entity';
import { ActivityLogEntity } from '../../activity-logs/entities/activity-log.entity';
import { NotificationEntity } from '../../notifications/entities/notification.entity';
import { WorkspaceRole } from '../../shared/enums/workspace-role.enum';
import { BoardRole } from '../../shared/enums/board-role.enum';
import { TaskPriority } from '../../shared/enums/task-priority.enum';
import { ActivityAction } from '../../shared/enums/activity-action.enum';
import { NotificationType } from '../../shared/enums/notification-type.enum';

async function runSeed() {
  console.log('🌱 Initializing TypeORM DataSource...');
  await AppDataSource.initialize();

  // Synchronize schema for seed
  await AppDataSource.synchronize(false);
  console.log('✨ Database schema synchronized.');

  const userRepo = AppDataSource.getRepository(UserEntity);
  const workspaceRepo = AppDataSource.getRepository(WorkspaceEntity);
  const workspaceMemberRepo = AppDataSource.getRepository(WorkspaceMemberEntity);
  const boardRepo = AppDataSource.getRepository(BoardEntity);
  const boardMemberRepo = AppDataSource.getRepository(BoardMemberEntity);
  const columnRepo = AppDataSource.getRepository(ColumnEntity);
  const taskRepo = AppDataSource.getRepository(TaskEntity);
  const taskAssigneeRepo = AppDataSource.getRepository(TaskAssigneeEntity);
  const commentRepo = AppDataSource.getRepository(CommentEntity);
  const activityLogRepo = AppDataSource.getRepository(ActivityLogEntity);
  const notificationRepo = AppDataSource.getRepository(NotificationEntity);

  // Check if already seeded
  const existingUser = await userRepo.findOne({ where: { email: 'alice@kanban.dev' } });
  if (existingUser) {
    console.log('ℹ️ Database already seeded. Skipping.');
    await AppDataSource.destroy();
    return;
  }

  console.log('👤 Creating demo users...');
  const defaultPassword = await bcrypt.hash('Password123!', 10);

  const alice = await userRepo.save(
    userRepo.create({
      email: 'alice@kanban.dev',
      name: 'Alice Johnson',
      passwordHash: defaultPassword,
      bio: 'Staff Software Architect & Tech Lead',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150',
    }),
  );

  const bob = await userRepo.save(
    userRepo.create({
      email: 'bob@kanban.dev',
      name: 'Bob Smith',
      passwordHash: defaultPassword,
      bio: 'Senior Full-Stack Engineer',
      avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
    }),
  );

  const charlie = await userRepo.save(
    userRepo.create({
      email: 'charlie@kanban.dev',
      name: 'Charlie Brown',
      passwordHash: defaultPassword,
      bio: 'Lead Product Designer & UX Specialist',
      avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
    }),
  );

  console.log('🏢 Creating workspace...');
  const workspace = await workspaceRepo.save(
    workspaceRepo.create({
      name: 'Acme Engineering',
      slug: 'acme-engineering',
      description: 'Core product engineering and architecture workspace',
      ownerId: alice.id,
    }),
  );

  await workspaceMemberRepo.save([
    workspaceMemberRepo.create({
      workspaceId: workspace.id,
      userId: alice.id,
      role: WorkspaceRole.OWNER,
    }),
    workspaceMemberRepo.create({
      workspaceId: workspace.id,
      userId: bob.id,
      role: WorkspaceRole.ADMIN,
    }),
    workspaceMemberRepo.create({
      workspaceId: workspace.id,
      userId: charlie.id,
      role: WorkspaceRole.MEMBER,
    }),
  ]);

  console.log('📋 Creating board...');
  const board = await boardRepo.save(
    boardRepo.create({
      workspaceId: workspace.id,
      title: 'Sprint 42: Real-Time Kanban',
      description: 'Sprint focused on live collaboration, fractional indexing, and Socket.IO scaling.',
      createdBy: alice.id,
      updatedBy: alice.id,
    }),
  );

  await boardMemberRepo.save([
    boardMemberRepo.create({ boardId: board.id, userId: alice.id, role: BoardRole.ADMIN }),
    boardMemberRepo.create({ boardId: board.id, userId: bob.id, role: BoardRole.MEMBER }),
    boardMemberRepo.create({ boardId: board.id, userId: charlie.id, role: BoardRole.MEMBER }),
  ]);

  console.log('🧱 Creating board columns...');
  const colBacklog = await columnRepo.save(
    columnRepo.create({
      boardId: board.id,
      title: 'Backlog',
      position: 1000.0,
      color: '#64748B',
    }),
  );

  const colInProgress = await columnRepo.save(
    columnRepo.create({
      boardId: board.id,
      title: 'In Progress',
      position: 2000.0,
      color: '#3B82F6',
    }),
  );

  const colReview = await columnRepo.save(
    columnRepo.create({
      boardId: board.id,
      title: 'Code Review',
      position: 3000.0,
      color: '#F59E0B',
    }),
  );

  const colDone = await columnRepo.save(
    columnRepo.create({
      boardId: board.id,
      title: 'Done',
      position: 4000.0,
      color: '#10B981',
    }),
  );

  console.log('📌 Creating tasks with fractional indexing...');
  const task1 = await taskRepo.save(
    taskRepo.create({
      boardId: board.id,
      columnId: colInProgress.id,
      title: 'Implement Socket.IO Redis adapter for multi-instance scaling',
      description: 'Configure @socket.io/redis-adapter with ioredis pub/sub clients to distribute room broadcasts across NestJS instances.',
      priority: TaskPriority.URGENT,
      position: 1000.0,
      createdBy: alice.id,
      updatedBy: alice.id,
      dueDate: new Date(Date.now() + 3 * 86400000),
    }),
  );

  const task2 = await taskRepo.save(
    taskRepo.create({
      boardId: board.id,
      columnId: colInProgress.id,
      title: 'Design accessible drag overlay with dnd-kit',
      description: 'Build keyboard-accessible drag handles, optimistic collision detection, and smooth drop animations.',
      priority: TaskPriority.HIGH,
      position: 2000.0,
      createdBy: charlie.id,
      updatedBy: charlie.id,
      dueDate: new Date(Date.now() + 5 * 86400000),
    }),
  );

  const task3 = await taskRepo.save(
    taskRepo.create({
      boardId: board.id,
      columnId: colReview.id,
      title: 'Add fractional indexing rebalance algorithm',
      description: 'Implement midpoint position math and trigger column position rebalancing when interval delta < 1e-6.',
      priority: TaskPriority.HIGH,
      position: 1000.0,
      createdBy: alice.id,
      updatedBy: alice.id,
    }),
  );

  const task4 = await taskRepo.save(
    taskRepo.create({
      boardId: board.id,
      columnId: colDone.id,
      title: 'Containerize PostgreSQL 16 and Redis 7 in docker-compose',
      description: 'Add persistent volumes, healthchecks, and environment configuration for local development.',
      priority: TaskPriority.MEDIUM,
      position: 1000.0,
      createdBy: alice.id,
      updatedBy: alice.id,
    }),
  );

  const task5 = await taskRepo.save(
    taskRepo.create({
      boardId: board.id,
      columnId: colBacklog.id,
      title: 'Set up end-to-end integration test suite with Jest & Supertest',
      description: 'Verify authenticated REST endpoints, role guards, and drag-and-drop state persistence.',
      priority: TaskPriority.MEDIUM,
      position: 1000.0,
      createdBy: bob.id,
      updatedBy: bob.id,
    }),
  );

  console.log('👥 Assigning tasks...');
  await taskAssigneeRepo.save([
    taskAssigneeRepo.create({ taskId: task1.id, userId: bob.id }),
    taskAssigneeRepo.create({ taskId: task2.id, userId: charlie.id }),
    taskAssigneeRepo.create({ taskId: task3.id, userId: alice.id }),
    taskAssigneeRepo.create({ taskId: task4.id, userId: alice.id }),
  ]);

  console.log('💬 Creating initial comments & activity logs...');
  await commentRepo.save([
    commentRepo.create({
      taskId: task1.id,
      authorId: bob.id,
      content: 'Redis adapter configured and benchmarked with sub-2ms propagation across local nodes.',
    }),
    commentRepo.create({
      taskId: task1.id,
      authorId: alice.id,
      content: 'Excellent progress! Make sure to test socket reconnection backoff.',
    }),
  ]);

  await activityLogRepo.save([
    activityLogRepo.create({
      workspaceId: workspace.id,
      boardId: board.id,
      taskId: task4.id,
      userId: alice.id,
      action: ActivityAction.TASK_MOVED,
      metadata: { fromColumn: 'Code Review', toColumn: 'Done', taskTitle: task4.title },
    }),
    activityLogRepo.create({
      workspaceId: workspace.id,
      boardId: board.id,
      taskId: task1.id,
      userId: alice.id,
      action: ActivityAction.TASK_ASSIGNED,
      metadata: { assigneeName: bob.name, taskTitle: task1.title },
    }),
  ]);

  await notificationRepo.save([
    notificationRepo.create({
      userId: bob.id,
      actorId: alice.id,
      type: NotificationType.TASK_ASSIGNED,
      title: 'New Task Assignment',
      message: `Alice assigned you to "${task1.title}"`,
      link: `/boards/${board.id}?task=${task1.id}`,
    }),
  ]);

  console.log('🎉 Seeding successfully completed!');
  console.log('👉 Demo Credentials:');
  console.log('   Email: alice@kanban.dev    Password: Password123! (Owner / Admin)');
  console.log('   Email: bob@kanban.dev      Password: Password123! (Member)');
  console.log('   Email: charlie@kanban.dev  Password: Password123! (Member)');

  await AppDataSource.destroy();
}

runSeed().catch((err) => {
  console.error('❌ Error executing seed:', err);
  process.exit(1);
});
