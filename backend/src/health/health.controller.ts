import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import {
  HealthCheckService,
  HealthCheck,
  TypeOrmHealthIndicator,
  HealthCheckError,
} from '@nestjs/terminus';
import { RedisService } from '../redis/redis.service';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    private health: HealthCheckService,
    private db: TypeOrmHealthIndicator,
    private redisService: RedisService,
  ) {}

  @Public()
  @Get()
  @HealthCheck()
  @ApiOperation({ summary: 'Health and readiness probe' })
  check() {
    return this.health.check([
      () => this.db.pingCheck('database'),
      async () => {
        const isRedisAlive = await this.redisService.ping();
        if (!isRedisAlive) {
          throw new HealthCheckError('Redis health check failed', {
            redis: { status: 'down' },
          });
        }
        return {
          redis: {
            status: 'up',
          },
        };
      },
    ]);
  }
}
