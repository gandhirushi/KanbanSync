import { Module, Global } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { BoardGateway } from './board.gateway';
import { PresenceService } from './presence.service';
import { UsersModule } from '../users/users.module';
import { BoardsModule } from '../boards/boards.module';
import { RedisModule } from '../redis/redis.module';

@Global()
@Module({
  imports: [
    UsersModule,
    BoardsModule,
    RedisModule,
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>(
          'jwt.secret',
          'kanban-jwt-access-super-secret-key-production-ready-min-32',
        ),
      }),
    }),
  ],
  providers: [BoardGateway, PresenceService],
  exports: [BoardGateway, PresenceService],
})
export class WebsocketModule {}
