import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { QueryFailedError, OptimisticLockVersionMismatchError } from 'typeorm';
import { Request, Response } from 'express';

@Catch(QueryFailedError, OptimisticLockVersionMismatchError)
export class TypeOrmExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(TypeOrmExceptionFilter.name);

  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Database operation failed';

    if (exception instanceof OptimisticLockVersionMismatchError) {
      status = HttpStatus.CONFLICT;
      message = 'This resource was updated by another user. Please refresh and try again.';
    } else if (exception instanceof QueryFailedError) {
      const err = exception as any;
      // PostgreSQL unique constraint violation code
      if (err.code === '23505') {
        status = HttpStatus.CONFLICT;
        message = 'A record with these unique details already exists.';
      }
      // PostgreSQL foreign key violation code
      else if (err.code === '23503') {
        status = HttpStatus.BAD_REQUEST;
        message = 'Referenced entity does not exist.';
      } else {
        this.logger.error(`Database query failed: ${err.message}`, err.stack);
      }
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      method: request.method,
      message,
    });
  }
}
