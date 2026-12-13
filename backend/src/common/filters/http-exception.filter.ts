import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { QueryFailedError, OptimisticLockVersionMismatchError } from 'typeorm';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message: string | object = 'Internal server error';
    let errors: any = null;
    const isProd = process.env.NODE_ENV === 'production';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, any>;
        message = resObj.message || exception.message;
        errors = resObj.errors || null;
      } else {
        message = res;
      }
    } else if (exception instanceof OptimisticLockVersionMismatchError) {
      status = HttpStatus.CONFLICT;
      message = 'This resource was updated by another user. Please refresh and try again.';
    } else if (exception instanceof QueryFailedError) {
      const err = exception as any;
      if (err.code === '23505') {
        // Unique constraint violation (e.g. duplicate email or slug)
        status = HttpStatus.CONFLICT;
        message = 'A record with these unique details already exists.';
      } else if (err.code === '23503') {
        // Foreign key violation
        status = HttpStatus.BAD_REQUEST;
        message = 'Referenced entity does not exist.';
      } else {
        this.logger.error(`Database query failed: ${err.message}`, err.stack);
        message = isProd ? 'Database operation failed' : err.message;
      }
    } else if (exception instanceof Error) {
      this.logger.error(`Unhandled Exception: ${exception.message}`, exception.stack);
      message = isProd ? 'Internal server error' : exception.message;
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request?.url || '',
      method: request?.method || '',
      message,
      ...(errors ? { errors } : {}),
    });
  }
}
