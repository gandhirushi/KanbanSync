import { HttpException, HttpStatus } from '@nestjs/common';
import { QueryFailedError, OptimisticLockVersionMismatchError } from 'typeorm';
import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let mockResponse: any;
  let mockRequest: any;
  let mockHost: any;
  let sentStatus: number;
  let sentJson: any;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    sentStatus = 0;
    sentJson = null;

    mockResponse = {
      status: jest.fn().mockImplementation((s: number) => {
        sentStatus = s;
        return mockResponse;
      }),
      json: jest.fn().mockImplementation((j: any) => {
        sentJson = j;
        return mockResponse;
      }),
    };

    mockRequest = {
      url: '/api/v1/tasks/123',
      method: 'PATCH',
    };

    mockHost = {
      switchToHttp: () => ({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    };
  });

  it('Scenario 1: formats standard NestJS HttpException correctly', () => {
    const exception = new HttpException('Task not found', HttpStatus.NOT_FOUND);

    filter.catch(exception, mockHost);

    expect(sentStatus).toBe(HttpStatus.NOT_FOUND);
    expect(sentJson.success).toBe(false);
    expect(sentJson.statusCode).toBe(404);
    expect(sentJson.message).toBe('Task not found');
    expect(sentJson.path).toBe('/api/v1/tasks/123');
    expect(sentJson.method).toBe('PATCH');
  });

  it('Scenario 2: converts OptimisticLockVersionMismatchError to 409 Conflict', () => {
    const exception = new OptimisticLockVersionMismatchError('TaskEntity', 1, 2);

    filter.catch(exception, mockHost);

    expect(sentStatus).toBe(HttpStatus.CONFLICT);
    expect(sentJson.statusCode).toBe(409);
    expect(sentJson.message).toContain('updated by another user');
  });

  it('Scenario 3: converts Postgres unique constraint error (23505) to 409 Conflict', () => {
    const exception = new QueryFailedError('INSERT INTO users...', [], new Error('duplicate key'));
    (exception as any).code = '23505';

    filter.catch(exception, mockHost);

    expect(sentStatus).toBe(HttpStatus.CONFLICT);
    expect(sentJson.statusCode).toBe(409);
    expect(sentJson.message).toContain('unique details already exists');
  });

  it('Scenario 4: converts Postgres foreign key error (23503) to 400 Bad Request', () => {
    const exception = new QueryFailedError('INSERT INTO tasks...', [], new Error('foreign key'));
    (exception as any).code = '23503';

    filter.catch(exception, mockHost);

    expect(sentStatus).toBe(HttpStatus.BAD_REQUEST);
    expect(sentJson.statusCode).toBe(400);
    expect(sentJson.message).toContain('Referenced entity does not exist');
  });

  it('Scenario 5: sanitizes internal error messages in production mode', () => {
    const origEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    const exception = new Error('Database password failed at line 42 SELECT * FROM secrets');
    filter.catch(exception, mockHost);

    expect(sentStatus).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(sentJson.statusCode).toBe(500);
    // MUST NOT leak internal SQL or secrets in production!
    expect(sentJson.message).toBe('Internal server error');

    process.env.NODE_ENV = origEnv;
  });
});
