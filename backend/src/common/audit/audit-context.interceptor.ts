import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuditContextService } from './audit-context.service';

/**
 * Global NestJS interceptor that binds the verified authenticated user ID
 * (`request.user.id`, populated by JwtAuthGuard / Passport) into AsyncLocalStorage
 * for the duration of the request. Untrusted request body fields are never read.
 */
@Injectable()
export class AuditContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    let userId: string | null = null;

    if (context.getType() === 'http') {
      const req = context.switchToHttp().getRequest();
      userId = typeof req?.user?.id === 'string' ? req.user.id : null;
    } else if (context.getType() === 'ws') {
      const client = context.switchToWs().getClient();
      userId =
        typeof client?.data?.user?.id === 'string'
          ? client.data.user.id
          : null;
    }

    return new Observable((subscriber) => {
      AuditContextService.run({ userId }, () => {
        const subscription = next.handle().subscribe({
          next: (value) => subscriber.next(value),
          error: (err) => subscriber.error(err),
          complete: () => subscriber.complete(),
        });
        subscriber.add(subscription);
      });
    });
  }
}
