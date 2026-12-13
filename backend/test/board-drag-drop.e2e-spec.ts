import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';

jest.setTimeout(60000);

describe('Board, Columns, Tasks & Fractional Indexing (e2e)', () => {
  let app: INestApplication;
  let aliceToken = '';
  let workspaceId = '';
  let boardId = '';
  let todoColumnId = '';
  let inProgressColumnId = '';
  let createdTaskId = '';
  let currentTaskVersion = 1;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.setGlobalPrefix('api/v1', { exclude: ['health'] });
    await app.init();

    // Sign in as Alice
    const authRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'alice@kanban.dev', password: 'Password123!' });

    aliceToken = authRes.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. GET /api/v1/workspaces should list workspaces for Alice', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/workspaces')
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    workspaceId = res.body.data[0].id;
  });

  it('2. GET /api/v1/boards?workspaceId=... should list boards', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/boards?workspaceId=${workspaceId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.length).toBeGreaterThan(0);
    boardId = res.body.data[0].id;
  });

  it('3. GET /api/v1/boards/:id should load columns and nested tasks in order', async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/boards/${boardId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.columns).toBeDefined();
    expect(res.body.data.columns.length).toBeGreaterThanOrEqual(4);

    const columns = res.body.data.columns;
    const inProgress = columns.find((c: any) => c.title === 'In Progress');
    const backlog = columns.find((c: any) => c.title === 'Backlog');

    expect(inProgress).toBeDefined();
    expect(backlog).toBeDefined();

    inProgressColumnId = inProgress.id;
    todoColumnId = backlog.id;
  });

  it('4. POST /api/v1/tasks should create a task with fractional position at bottom', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        boardId,
        columnId: todoColumnId,
        title: 'E2E Drag and drop test task',
        description: 'Verifies fractional position midpoint math',
        priority: 'HIGH',
      })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    expect(res.body.data.position).toBeGreaterThanOrEqual(1000.0);
    expect(res.body.data.version).toBe(1);

    createdTaskId = res.body.data.id;
    currentTaskVersion = res.body.data.version;
  });

  it('5. PATCH /api/v1/tasks/:id/move should calculate midpoint position when dropped between items', async () => {
    // Drop task between 1000.0 and 2000.0 -> expected midpoint 1500.0
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${createdTaskId}/move`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        targetColumnId: inProgressColumnId,
        prevPosition: 1000.0,
        nextPosition: 2000.0,
        expectedVersion: currentTaskVersion,
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.columnId).toBe(inProgressColumnId);
    expect(res.body.data.position).toBe(1500.0);
    expect(res.body.data.version).toBe(currentTaskVersion + 1);

    currentTaskVersion = res.body.data.version;
  });

  it('6. PATCH /api/v1/tasks/:id/move should reject concurrent move with OCC 409 Conflict', async () => {
    // Send stale expectedVersion = 1 when current version is 2
    const res = await request(app.getHttpServer())
      .patch(`/api/v1/tasks/${createdTaskId}/move`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .send({
        targetColumnId: inProgressColumnId,
        prevPosition: 1500.0,
        nextPosition: 2000.0,
        expectedVersion: 1, // Stale!
      })
      .expect(409);

    expect(res.body.success).toBe(false);
    expect(res.body.statusCode).toBe(409);
  });

  it('7. DELETE /api/v1/tasks/:id should remove the test task', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/tasks/${createdTaskId}`)
      .set('Authorization', `Bearer ${aliceToken}`)
      .expect(200);
  });
});
