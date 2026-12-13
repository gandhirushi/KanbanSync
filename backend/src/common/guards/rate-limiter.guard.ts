import {
  Injectable,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Logger,
  Optional,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { RedisService } from '../../redis/redis.service';
import {
  THROTTLE_LIMIT_KEY,
  THROTTLE_TTL_KEY,
  SKIP_THROTTLE_KEY,
} from '../decorators/throttle.decorator';

@Injectable()
export class RateLimiterGuard implements CanActivate {
  private readonly logger = new Logger(RateLimiterGuard.name);
  private readonly DEFAULT_LIMIT = 120; // 120 requests per minute by default
  private readonly DEFAULT_TTL = 60; // 60 seconds window

  constructor(
    private readonly reflector: Reflector,
    @Optional() private readonly redisService?: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isSkipped = this.reflector.getAllAndOverride<boolean>(SKIP_THROTTLE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isSkipped) {
      return true;
    }

    const httpContext = context.switchToHttp();
    const req = httpContext.getRequest<Request>();
    const res = httpContext.getResponse<Response>();

    // Skip rate limiting if Redis is not configured or in unit test mocks without Redis
    if (!this.redisService) {
      return true;
    }

    const limit =
      this.reflector.getAllAndOverride<number>(THROTTLE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || this.DEFAULT_LIMIT;

    const ttl =
      this.reflector.getAllAndOverride<number>(THROTTLE_TTL_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || this.DEFAULT_TTL;

    // Track by user ID if authenticated, otherwise by client IP
    const user = (req as any).user;
    const identifier = user?.id ? `user:${user.id}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const routeKey = `${req.method}:${req.baseUrl || ''}${req.path || ''}`;
    const redisKey = `ratelimit:${identifier}:${routeKey}`;

    try {
      const client = this.redisService.getClient();
      const current = await client.incr(redisKey);

      if (current === 1) {
        await client.expire(redisKey, ttl);
      }

      // Add rate limit headers to response
      if (res && typeof res.setHeader === 'function') {
        res.setHeader('X-RateLimit-Limit', limit);
        res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - current));
      }

      if (current > limit) {
        if (res && typeof res.setHeader === 'function') {
          res.setHeader('Retry-After', ttl);
        }
        this.logger.warn(
          `Rate limit exceeded for ${identifier} on ${req.method} ${req.url} (${current}/${limit})`,
        );
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            message: 'Too many requests. Please slow down and try again later.',
            retryAfterSeconds: ttl,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      return true;
    } catch (err: any) {
      if (err instanceof HttpException) {
        throw err;
      }
      // Fail open if Redis fails, but log the warning
      this.logger.warn(`Rate limiter Redis check failed (failing open): ${err.message}`);
      return true;
    }
  }
}
