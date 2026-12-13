import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DueDateNotificationsService } from '../notifications/due-date-notifications.service';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });

  const dueDateService = app.get(DueDateNotificationsService);
  console.log('\n--- 🚀 Triggering Task Due Date Notification Check ---');
  const summary = await dueDateService.processDueDateNotifications();
  console.log('\n--- ✅ Check Completed ---');
  console.log(JSON.stringify(summary, null, 2));

  await app.close();
  process.exit(0);
}

bootstrap().catch((err) => {
  console.error('Failed to trigger due date check:', err);
  process.exit(1);
});
