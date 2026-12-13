import { Global, Module } from '@nestjs/common';
import { AuditContextService } from './audit-context.service';
import { AuditContextInterceptor } from './audit-context.interceptor';
import { AuditSubscriber } from './audit.subscriber';

@Global()
@Module({
  providers: [AuditContextService, AuditContextInterceptor, AuditSubscriber],
  exports: [AuditContextService, AuditContextInterceptor, AuditSubscriber],
})
export class AuditModule {}
