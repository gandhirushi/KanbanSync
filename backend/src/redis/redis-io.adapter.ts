import { IoAdapter } from '@nestjs/platform-socket.io';
import { ServerOptions } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import Redis from 'ioredis';
import { ConfigService } from '@nestjs/config';
import { INestApplicationContext, Logger } from '@nestjs/common';

export class RedisIoAdapter extends IoAdapter {
  private adapterConstructor: ReturnType<typeof createAdapter>;
  private pubClient?: Redis;
  private subClient?: Redis;
  private readonly logger = new Logger(RedisIoAdapter.name);

  constructor(
    app: INestApplicationContext,
    private readonly configService: ConfigService,
  ) {
    super(app);
  }

  async connectToRedis(): Promise<void> {
    try {
      const host = this.configService.get<string>('redis.host', 'localhost');
      const port = this.configService.get<number>('redis.port', 6379);
      const password = this.configService.get<string>('redis.password');

      this.pubClient = new Redis({
        host,
        port,
        password: password || undefined,
        maxRetriesPerRequest: null,
        connectTimeout: 5000,
        retryStrategy: (times) => Math.min(times * 100, 3000),
      });
      this.subClient = this.pubClient.duplicate();

      this.pubClient.on('error', (err) => this.logger.error('Redis PubClient error:', err));
      this.subClient.on('error', (err) => this.logger.error('Redis SubClient error:', err));

      this.adapterConstructor = createAdapter(this.pubClient, this.subClient);
      this.logger.log('📡 Connected Socket.IO Redis adapter for cross-instance Pub/Sub broadcasting');
    } catch (err: any) {
      this.logger.warn(`Redis adapter connection failed: ${err.message}. Falling back to in-memory adapter.`);
    }
  }

  async close(): Promise<void> {
    try {
      if (this.pubClient) {
        await this.pubClient.quit();
      }
      if (this.subClient) {
        await this.subClient.quit();
      }
      this.logger.log('Closed Socket.IO Redis pub/sub clients gracefully');
    } catch (err: any) {
      this.logger.error(`Error closing Redis adapter clients: ${err.message}`);
    }
  }

  createIOServer(port: number, options?: ServerOptions): any {
    const nodeEnv = this.configService.get<string>('nodeEnv', 'development');
    const corsOriginRaw = this.configService.get<string>('corsOrigin', 'http://localhost:3000');
    const configuredOrigins = corsOriginRaw
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean);
    const allowedOrigins =
      nodeEnv !== 'production'
        ? Array.from(new Set([...configuredOrigins, 'http://localhost:3000', 'http://127.0.0.1:3000']))
        : configuredOrigins;

    const server = super.createIOServer(port, {
      ...options,
      cors: {
        origin: allowedOrigins,
        credentials: true,
      },
    });

    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor);
    }

    return server;
  }
}
