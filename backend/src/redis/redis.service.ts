import {
  Injectable,
  Inject,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import Redis from 'ioredis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis) {}

  getClient(): Redis {
    return this.redis;
  }

  async get(key: string): Promise<string | null> {
    try {
      return await this.redis.get(key);
    } catch (err) {
      this.logger.error(`Redis GET failed for key: ${key}`, err);
      return null;
    }
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    try {
      if (ttlSeconds) {
        await this.redis.set(key, value, 'EX', ttlSeconds);
      } else {
        await this.redis.set(key, value);
      }
    } catch (err) {
      this.logger.error(`Redis SET failed for key: ${key}`, err);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.redis.del(key);
    } catch (err) {
      this.logger.error(`Redis DEL failed for key: ${key}`, err);
    }
  }

  async sadd(key: string, ...members: string[]): Promise<void> {
    try {
      await this.redis.sadd(key, ...members);
    } catch (err) {
      this.logger.error(`Redis SADD failed for key: ${key}`, err);
    }
  }

  async srem(key: string, ...members: string[]): Promise<void> {
    try {
      await this.redis.srem(key, ...members);
    } catch (err) {
      this.logger.error(`Redis SREM failed for key: ${key}`, err);
    }
  }

  async smembers(key: string): Promise<string[]> {
    try {
      return await this.redis.smembers(key);
    } catch (err) {
      this.logger.error(`Redis SMEMBERS failed for key: ${key}`, err);
      return [];
    }
  }

  async expire(key: string, seconds: number): Promise<void> {
    try {
      await this.redis.expire(key, seconds);
    } catch (err) {
      this.logger.error(`Redis EXPIRE failed for key: ${key}`, err);
    }
  }

  async hset(key: string, field: string, value: string): Promise<void> {
    try {
      await this.redis.hset(key, field, value);
    } catch (err) {
      this.logger.error(`Redis HSET failed for key: ${key}, field: ${field}`, err);
    }
  }

  async hget(key: string, field: string): Promise<string | null> {
    try {
      return await this.redis.hget(key, field);
    } catch (err) {
      this.logger.error(`Redis HGET failed for key: ${key}, field: ${field}`, err);
      return null;
    }
  }

  async hdel(key: string, ...fields: string[]): Promise<void> {
    try {
      if (fields.length > 0) {
        await this.redis.hdel(key, ...fields);
      }
    } catch (err) {
      this.logger.error(`Redis HDEL failed for key: ${key}`, err);
    }
  }

  async hgetall(key: string): Promise<Record<string, string>> {
    try {
      return await this.redis.hgetall(key);
    } catch (err) {
      this.logger.error(`Redis HGETALL failed for key: ${key}`, err);
      return {};
    }
  }

  async scard(key: string): Promise<number> {
    try {
      return await this.redis.scard(key);
    } catch (err) {
      this.logger.error(`Redis SCARD failed for key: ${key}`, err);
      return 0;
    }
  }

  async ping(): Promise<boolean> {
    try {
      const res = await this.redis.ping();
      return res === 'PONG';
    } catch (err) {
      this.logger.error('Redis PING check failed', err);
      return false;
    }
  }

  async onModuleDestroy() {
    this.logger.log('Disconnecting Redis client...');
    await this.redis.quit();
  }
}
