import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  NotificationEntity,
  NotificationMetadata,
} from './entities/notification.entity';
import { NotificationType } from '../shared/enums/notification-type.enum';

export interface CreateNotificationInput {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  message: string;
  link?: string | null;
  metadata?: NotificationMetadata | null;
  dedupeKey?: string | null;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationEntity)
    private readonly notificationRepo: Repository<NotificationEntity>,
  ) {}

  async create(data: CreateNotificationInput): Promise<NotificationEntity> {
    const notification = this.notificationRepo.create({
      userId: data.userId,
      actorId: data.actorId || null,
      type: data.type,
      title: data.title,
      message: data.message,
      link: data.link || null,
      metadata: data.metadata ?? null,
      dedupeKey: data.dedupeKey ?? null,
    });
    return this.notificationRepo.save(notification);
  }

  /**
   * Idempotently creates a notification keyed by (userId, type, dedupeKey).
   * Safely handles concurrent inserts via PostgreSQL unique constraint (23505).
   */
  async createIfNotExists(
    data: CreateNotificationInput & { dedupeKey: string },
  ): Promise<{ notification: NotificationEntity; created: boolean }> {
    const existing = await this.notificationRepo.findOne({
      where: {
        userId: data.userId,
        type: data.type,
        dedupeKey: data.dedupeKey,
      },
    });
    if (existing) {
      return { notification: existing, created: false };
    }

    try {
      const createdNotification = await this.create(data);
      return { notification: createdNotification, created: true };
    } catch (err: any) {
      const pgCode = err?.code || err?.driverError?.code;
      if (pgCode === '23505') {
        const concurrentExisting = await this.notificationRepo.findOne({
          where: {
            userId: data.userId,
            type: data.type,
            dedupeKey: data.dedupeKey,
          },
        });
        if (concurrentExisting) {
          return { notification: concurrentExisting, created: false };
        }
      }
      throw err;
    }
  }

  async findForUser(userId: string, limit = 30): Promise<NotificationEntity[]> {
    return this.notificationRepo.find({
      where: { userId },
      relations: ['actor'],
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async markAsRead(id: string, userId: string): Promise<NotificationEntity> {
    const notification = await this.notificationRepo.findOne({
      where: { id, userId },
    });
    if (!notification) {
      throw new NotFoundException('Notification not found');
    }

    notification.isRead = true;
    return this.notificationRepo.save(notification);
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.notificationRepo.update({ userId, isRead: false }, { isRead: true });
  }
}
