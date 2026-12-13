import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
  HttpException,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request, Response } from 'express';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const httpContext = context.switchToHttp();
    const req = httpContext.getRequest<Request>();
    const res = httpContext.getResponse<Response>();
    if (!req) return next.handle();

    const { method, url } = req;
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - now;
          const user = (req as any).user;
          const userId = user?.id || 'anonymous';
          const statusCode = res?.statusCode || 200;
          this.logger.log(`[${statusCode}] ${method} ${url} - user:${userId} ip:${ip} +${duration}ms`);
        },
        error: (err: any) => {
          const duration = Date.now() - now;
          const user = (req as any).user;
          const userId = user?.id || 'anonymous';
          const statusCode = err instanceof HttpException ? err.getStatus() : 500;
          this.logger.warn(`[${statusCode}] ${method} ${url} - user:${userId} ip:${ip} +${duration}ms - ${err.message}`);
        },
      }),
    );
  }
}
