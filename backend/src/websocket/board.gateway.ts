import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PresenceService } from './presence.service';
import { UsersService } from '../users/users.service';
import { BoardsService } from '../boards/boards.service';

export interface AuthenticatedSocket extends Socket {
  data: {
    user: {
      id: string;
      email: string;
      name: string;
      avatarUrl?: string | null;
    };
    activeBoardId?: string;
  };
}

@WebSocketGateway({
  cors: {
    origin: '*',
    credentials: true,
  },
})
export class BoardGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(BoardGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly boardsService: BoardsService,
    private readonly presenceService: PresenceService,
  ) {}

  afterInit(server: Server) {
    this.logger.log('⚡ Socket.IO Gateway initialized');
  }

  async handleConnection(client: Socket) {
    try {
      // Extract token from auth handshake or cookie
      let token = client.handshake.auth?.token;
      if (!token && client.handshake.headers?.cookie) {
        const cookies = client.handshake.headers.cookie
          .split(';')
          .reduce((acc: Record<string, string>, item) => {
            const [k, v] = item.trim().split('=');
            acc[k] = decodeURIComponent(v);
            return acc;
          }, {});
        token = cookies.access_token;
      }

      if (!token) {
        this.logger.warn(`Socket connection rejected: No token provided (${client.id})`);
        client.disconnect();
        return;
      }

      // Remove Bearer prefix if passed
      if (token.startsWith('Bearer ')) {
        token = token.slice(7);
      }

      const secret = this.configService.get<string>(
        'jwt.secret',
        'kanban-jwt-access-super-secret-key-production-ready-min-32',
      );
      const payload = this.jwtService.verify(token, { secret });

      const user = await this.usersService.findById(payload.sub);
      if (!user) {
        this.logger.warn(`Socket connection rejected: User ${payload.sub} not found`);
        client.disconnect();
        return;
      }

      // Attach user to socket session
      (client as AuthenticatedSocket).data = {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          avatarUrl: user.avatarUrl,
        },
      };

      // Also join individual user room for targeted notifications
      client.join(`user:${user.id}`);
      this.logger.log(`Client authenticated: ${user.name} (${user.email}) [${client.id}]`);
    } catch (err: any) {
      this.logger.error(`Socket authentication failed: ${err.message}`);
      client.disconnect();
    }
  }

  async handleDisconnect(client: AuthenticatedSocket) {
    const user = client.data?.user;
    const boardId = client.data?.activeBoardId;

    if (user && boardId) {
      const remainingUsers = await this.presenceService.removeUser(boardId, user.id, client.id);
      this.server.to(`board:${boardId}`).emit('presence:sync', {
        boardId,
        activeMembers: remainingUsers,
      });
      this.logger.log(`${user.name} left board presence for ${boardId}`);
    }

    this.logger.log(`Client disconnected: ${client.id}`);
  }

  @SubscribeMessage('board:join')
  async handleJoinBoard(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { boardId: string },
  ) {
    const user = client.data?.user;
    if (!user || !data?.boardId) return { success: false, error: 'Unauthorized' };

    try {
      // Authorize that user has access to board via lean indexed check
      await this.boardsService.assertBoardAccess(data.boardId, user.id);

      const room = `board:${data.boardId}`;
      client.join(room);
      client.data.activeBoardId = data.boardId;

      // Add to Redis presence tracker with socket tracking
      const activeMembers = await this.presenceService.addUser(data.boardId, user, client.id);

      // Broadcast updated presence to all board viewers
      this.server.to(room).emit('presence:sync', {
        boardId: data.boardId,
        activeMembers,
      });

      this.logger.log(`${user.name} joined board room: ${room}`);
      return { success: true };
    } catch (err: any) {
      this.logger.warn(`Failed board:join by ${user.id}: ${err.message}`);
      return { success: false, error: err.message };
    }
  }

  @SubscribeMessage('board:leave')
  async handleLeaveBoard(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { boardId: string },
  ) {
    const user = client.data?.user;
    if (!user || !data?.boardId) return { success: false };

    const room = `board:${data.boardId}`;
    client.leave(room);
    client.data.activeBoardId = undefined;

    const remaining = await this.presenceService.removeUser(data.boardId, user.id, client.id);
    this.server.to(room).emit('presence:sync', {
      boardId: data.boardId,
      activeMembers: remaining,
    });

    return { success: true };
  }

  @SubscribeMessage('presence:heartbeat')
  async handleHeartbeat(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { boardId: string },
  ) {
    const user = client.data?.user;
    if (user && data?.boardId) {
      await this.presenceService.heartbeat(data.boardId, user.id);
    }
    return { success: true };
  }

  @SubscribeMessage('user:typing')
  handleTyping(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { boardId: string; taskId: string; isTyping: boolean },
  ) {
    const user = client.data?.user;
    if (!user || !data?.boardId) return;

    // Broadcast typing indicator to other users in the board
    client.to(`board:${data.boardId}`).emit('user:typing', {
      boardId: data.boardId,
      taskId: data.taskId,
      user: { id: user.id, name: user.name },
      isTyping: data.isTyping,
    });
  }

  @SubscribeMessage('workspace:join')
  async handleJoinWorkspace(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { workspaceId: string },
  ) {
    const user = client.data?.user;
    if (!user || !data?.workspaceId) return { success: false, error: 'Unauthorized' };

    const isMember = await this.boardsService.assertWorkspaceAccess(data.workspaceId, user.id);
    if (!isMember) {
      this.logger.warn(`User ${user.id} denied unauthorized access to workspace room: ${data.workspaceId}`);
      return { success: false, error: 'Forbidden: You do not belong to this workspace' };
    }

    const room = `workspace:${data.workspaceId}`;
    client.join(room);
    this.logger.log(`${user.name} joined workspace room: ${room}`);
    return { success: true };
  }

  @SubscribeMessage('workspace:leave')
  async handleLeaveWorkspace(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { workspaceId: string },
  ) {
    if (!data?.workspaceId) return { success: false };
    const room = `workspace:${data.workspaceId}`;
    client.leave(room);
    return { success: true };
  }

  // --- Broadcast methods for REST services ---

  broadcastTaskCreated(boardId: string, task: any) {
    this.server.to(`board:${boardId}`).emit('task:created', task);
  }

  broadcastTaskUpdated(boardId: string, task: any) {
    this.server.to(`board:${boardId}`).emit('task:updated', task);
  }

  broadcastTaskMoved(boardId: string, payload: any) {
    this.server.to(`board:${boardId}`).emit('task:moved', payload);
  }

  broadcastTaskDeleted(boardId: string, payload: { taskId: string; columnId: string }) {
    this.server.to(`board:${boardId}`).emit('task:deleted', payload);
  }

  broadcastColumnCreated(boardId: string, column: any) {
    this.server.to(`board:${boardId}`).emit('column:created', column);
  }

  broadcastColumnReordered(boardId: string, column: any) {
    this.server.to(`board:${boardId}`).emit('column:reordered', column);
  }

  broadcastColumnDeleted(boardId: string, payload: { columnId: string }) {
    this.server.to(`board:${boardId}`).emit('column:deleted', payload);
  }

  broadcastNotification(userId: string, notification: any) {
    if (!this.server) return;
    this.server.to(`user:${userId}`).emit('notification:new', notification);
  }

  broadcastWorkspaceMemberAdded(workspaceId: string, member: any) {
    this.server.to(`workspace:${workspaceId}`).emit('workspace:member:added' as any, { workspaceId, member });
    if (member?.userId) {
      this.server.to(`user:${member.userId}`).emit('workspace:member:added' as any, { workspaceId, member });
    }
  }

  broadcastWorkspaceMemberRemoved(workspaceId: string, memberUserId: string) {
    this.server.to(`workspace:${workspaceId}`).emit('workspace:member:removed' as any, { workspaceId, memberUserId });
    this.server.to(`user:${memberUserId}`).emit('workspace:member:removed' as any, { workspaceId, memberUserId });
  }

  broadcastWorkspaceMemberUpdated(workspaceId: string, member: any) {
    this.server.to(`workspace:${workspaceId}`).emit('workspace:member:updated' as any, { workspaceId, member });
    if (member?.userId) {
      this.server.to(`user:${member.userId}`).emit('workspace:member:updated' as any, { workspaceId, member });
    }
  }

  broadcastWorkspaceUpdated(workspaceId: string, workspace: any) {
    this.server.to(`workspace:${workspaceId}`).emit('workspace:updated' as any, { workspaceId, workspace });
  }

  broadcastWorkspaceDeleted(workspaceId: string) {
    this.server.to(`workspace:${workspaceId}`).emit('workspace:deleted' as any, { workspaceId });
  }
}
