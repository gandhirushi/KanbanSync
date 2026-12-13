import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../users/users.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { hashPassword, comparePassword } from '../common/utils/hash.util';
import { UserEntity } from '../users/entities/user.entity';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto): Promise<{
    user: Omit<UserEntity, 'passwordHash' | 'refreshToken'>;
    accessToken: string;
    refreshToken: string;
  }> {
    const existing = await this.usersService.findByEmail(dto.email);
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await hashPassword(dto.password);
    const user = await this.usersService.create({
      email: dto.email,
      name: dto.name,
      passwordHash,
    });

    const tokens = await this.generateTokens(user.id, user.email, user.name);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    const { passwordHash: _, refreshToken: __, ...safeUser } = user as any;
    return {
      user: safeUser,
      ...tokens,
    };
  }

  async login(dto: LoginDto): Promise<{
    user: Omit<UserEntity, 'passwordHash' | 'refreshToken'>;
    accessToken: string;
    refreshToken: string;
  }> {
    const user = await this.usersService.findByEmailWithPassword(dto.email);
    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const isPasswordValid = await comparePassword(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.generateTokens(user.id, user.email, user.name);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    const { passwordHash: _, refreshToken: __, ...safeUser } = user as any;
    return {
      user: safeUser,
      ...tokens,
    };
  }

  async refreshTokens(
    userId: string,
    incomingRefreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const user = await this.usersService.findByIdWithRefreshToken(userId);
    if (!user || !user.refreshToken) {
      throw new UnauthorizedException('Access denied. No active session.');
    }

    // Verify token validity
    const refreshSecret = this.configService.get<string>(
      'jwt.refreshSecret',
      'kanban-jwt-refresh-super-secret-key-production-ready-min-32',
    );

    try {
      this.jwtService.verify(incomingRefreshToken, { secret: refreshSecret });
    } catch (err) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    if (user.refreshToken !== incomingRefreshToken) {
      // Possible token reuse detected -> invalidate token
      await this.usersService.updateRefreshToken(userId, null);
      throw new UnauthorizedException('Token rotation violation. Please sign in again.');
    }

    const tokens = await this.generateTokens(user.id, user.email, user.name);
    await this.usersService.updateRefreshToken(user.id, tokens.refreshToken);

    return tokens;
  }

  async logout(userId: string): Promise<void> {
    await this.usersService.updateRefreshToken(userId, null);
  }

  private async generateTokens(
    userId: string,
    email: string,
    name: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = { sub: userId, email, name };

    const accessSecret = this.configService.get<string>(
      'jwt.secret',
      'kanban-jwt-access-super-secret-key-production-ready-min-32',
    );
    const accessExpiration = this.configService.get<string>('jwt.expiration', '15m');

    const refreshSecret = this.configService.get<string>(
      'jwt.refreshSecret',
      'kanban-jwt-refresh-super-secret-key-production-ready-min-32',
    );
    const refreshExpiration = this.configService.get<string>(
      'jwt.refreshExpiration',
      '7d',
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, {
        secret: accessSecret,
        expiresIn: accessExpiration,
      }),
      this.jwtService.signAsync(payload, {
        secret: refreshSecret,
        expiresIn: refreshExpiration,
      }),
    ]);

    return { accessToken, refreshToken };
  }
}
