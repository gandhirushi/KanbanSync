import { Injectable } from '@nestjs/common';
import { AsyncLocalStorage } from 'async_hooks';

export interface AuditContextStore {
  userId: string | null;
}

/**
 * Request-scoped audit actor context powered by Node.js AsyncLocalStorage.
 * Allows TypeORM subscribers and shared audit utilities to read the currently
 * authenticated user's ID without threading it through every repository call.
 */
@Injectable()
export class AuditContextService {
  private static readonly storage = new AsyncLocalStorage<AuditContextStore>();

  static run<T>(context: AuditContextStore, callback: () => T): T {
    return AuditContextService.storage.run(
      { userId: context.userId ?? null },
      callback,
    );
  }

  static getCurrentUserId(): string | null {
    return AuditContextService.storage.getStore()?.userId ?? null;
  }

  static setCurrentUserId(userId: string | null): void {
    const store = AuditContextService.storage.getStore();
    if (store) {
      store.userId = userId ?? null;
    }
  }

  run<T>(context: AuditContextStore, callback: () => T): T {
    return AuditContextService.run(context, callback);
  }

  getCurrentUserId(): string | null {
    return AuditContextService.getCurrentUserId();
  }

  setCurrentUserId(userId: string | null): void {
    AuditContextService.setCurrentUserId(userId);
  }
}
