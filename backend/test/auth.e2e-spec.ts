import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';

jest.setTimeout(60000);

describe('Auth & Health (e2e)', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Health check', () => {
    it('/health (GET) should report database and redis UP', async () => {
      const response = await request(app.getHttpServer())
        .get('/health')
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.status).toBe('ok');
      expect(response.body.data.info.database.status).toBe('up');
      expect(response.body.data.info.redis.status).toBe('up');
    });
  });

  describe('Authentication flow', () => {
    let aliceAccessToken = '';
    let aliceRefreshToken = '';

    it('/api/v1/auth/login (POST) should sign in seeded Alice successfully', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'alice@kanban.dev',
          password: 'Password123!',
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.refreshToken).toBeDefined();
      expect(response.body.data.user.email).toBe('alice@kanban.dev');
      expect(response.body.data.user.name).toBe('Alice Johnson');

      aliceAccessToken = response.body.data.accessToken;
      aliceRefreshToken = response.body.data.refreshToken;
    });

    it('/api/v1/users/me (GET) should return profile for authenticated user', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${aliceAccessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.email).toBe('alice@kanban.dev');
      expect(response.body.data.name).toBe('Alice Johnson');
    });

    it('/api/v1/users/me (GET) should reject unauthenticated request', async () => {
      await request(app.getHttpServer())
        .get('/api/v1/users/me')
        .expect(401);
    });

    it('/api/v1/auth/login (POST) should fail with invalid credentials', async () => {
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({
          email: 'alice@kanban.dev',
          password: 'WrongPassword!',
        })
        .expect(401);
    });

    it('/api/v1/auth/refresh (POST) should rotate tokens successfully', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/refresh')
        .send({
          refreshToken: aliceRefreshToken,
        })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.refreshToken).toBeDefined();
    });

    it('/api/v1/auth/register (POST) should register a new unique user', async () => {
      const uniqueEmail = `test_${Date.now()}@kanban.dev`;
      const response = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({
          email: uniqueEmail,
          password: 'Password123!',
          name: 'Test Engineer',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data.accessToken).toBeDefined();
      expect(response.body.data.user.email).toBe(uniqueEmail);
      expect(response.body.data.user.name).toBe('Test Engineer');
    });
  });
});
