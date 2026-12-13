import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RateLimiterGuard } from './rate-limiter.guard';
import { RedisService } from '../../redis/redis.service';

describe('RateLimiterGuard', () => {
  let guard: RateLimiterGuard;
  let reflector: Reflector;
  let mockRedisClient: any;
  let mockRedisService: any;

  beforeEach(() => {
    reflector = new Reflector();
    mockRedisClient = {
      incr: jest.fn(),
      expire: jest.fn(),
    };
    mockRedisService = {
      getClient: jest.fn().mockReturnValue(mockRedisClient),
    };
    guard = new RateLimiterGuard(reflector, mockRedisService as RedisService);
  });

  const createMockContext = (
    ip: string = '127.0.0.1',
    user?: { id: string },
    method: string = 'GET',
    url: string = '/api/v1/tasks',
  ): { context: ExecutionContext; headers: Record<string, any> } => {
    const headers: Record<string, any> = {};
    const req: any = {
      ip,
      method,
      url,
      path: url,
      baseUrl: '',
      socket: { remoteAddress: ip },
      user,
    };
    const res: any = {
      setHeader: jest.fn((k, v) => {
        headers[k] = v;
      }),
    };

    const context: any = {
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => res,
      }),
      getHandler: () => ({}),
      getClass: () => ({}),
    };

    return { context, headers };
  };

  it('Scenario 1: allows request and increments counter when under limit', async () => {
    mockRedisClient.incr.mockResolvedValue(1);
    mockRedisClient.expire.mockResolvedValue(1);

    const { context, headers } = createMockContext();
    const result = await guard.canActivate(context);

    expect(result).toBe(true);
    expect(mockRedisClient.incr).toHaveBeenCalled();
    expect(mockRedisClient.expire).toHaveBeenCalledWith(expect.any(String), 60);
    expect(headers['X-RateLimit-Limit']).toBe(120);
    expect(headers['X-RateLimit-Remaining']).toBe(119);
  });

  it('Scenario 2: throws 429 TooManyRequests when limit is exceeded', async () => {
    mockRedisClient.incr.mockResolvedValue(121); // Exceeds default limit 120

    const { context, headers } = createMockContext();

    await expect(guard.canActivate(context)).rejects.toThrow(HttpException);
    expect(headers['Retry-After']).toBe(60);
  });

  it('Scenario 3: skips rate limiting when SkipThrottle decorator is present', async () => {
    jest.spyOn(reflector, 'getAllAndOverride').mockReturnValue(true);

    const { context } = createMockContext();
    const result = await guard.canActivate(context);

    expect(result).toBe(true);
    expect(mockRedisClient.incr).not.toHaveBeenCalled();
  });

  it('Scenario 4: uses authenticated user ID for bucket key if available', async () => {
    mockRedisClient.incr.mockResolvedValue(5);

    const { context } = createMockContext('192.168.1.1', { id: 'user-vip-123' });
    await guard.canActivate(context);

    expect(mockRedisClient.incr).toHaveBeenCalledWith(
      expect.stringContaining('ratelimit:user:user-vip-123'),
    );
  });

  it('Scenario 5: fails open gracefully if Redis throws an unexpected error', async () => {
    mockRedisClient.incr.mockRejectedValue(new Error('Redis connection lost'));

    const { context } = createMockContext();
    const result = await guard.canActivate(context);

    expect(result).toBe(true);
  });
});
