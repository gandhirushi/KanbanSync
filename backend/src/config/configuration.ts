import * as path from 'path';
import { AppConfig } from './config.interface';

function resolveAllowedCodebaseRoots(nodeEnv: string): string[] {
  const raw = (process.env.CODEBASE_ALLOWED_ROOTS || '').trim();
  if (raw) {
    return raw
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => path.resolve(entry));
  }
  if (nodeEnv !== 'production') {
    const cwd = process.cwd();
    return Array.from(new Set([path.resolve(cwd, '..'), path.resolve(cwd)]));
  }
  return [];
}

export default (): AppConfig => {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const schedulerEnabledEnv = process.env.DUE_DATE_SCHEDULER_ENABLED;
  const schedulerEnabled =
    schedulerEnabledEnv !== undefined
      ? schedulerEnabledEnv.toLowerCase() === 'true'
      : nodeEnv !== 'test';

  const corsOrigin = process.env.CORS_ORIGIN || 'http://localhost:3000';
  const primaryOrigin =
    corsOrigin
      .split(',')
      .map((entry) => entry.trim().replace(/\/+$/, ''))
      .find(Boolean) || 'http://localhost:3000';
  const frontendUrl = (
    process.env.FRONTEND_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    primaryOrigin
  ).replace(/\/+$/, '');

  return {
    nodeEnv,
    port: parseInt(process.env.PORT || '4000', 10),
    corsOrigin,
    frontendUrl,
    timezone: process.env.APP_TIMEZONE || process.env.TZ || 'UTC',
    dueDateScheduler: {
      enabled: schedulerEnabled,
      cron: process.env.DUE_DATE_CHECK_CRON || '*/15 * * * *',
    },
    smtp: {
      host: process.env.SMTP_HOST || '',
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: (process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
      user: process.env.SMTP_USER || undefined,
      pass: process.env.SMTP_PASS || undefined,
      from: process.env.SMTP_FROM || 'KanbanSync Reports <no-reply@kanbansync.dev>',
    },
    database: {
      host: process.env.POSTGRES_HOST || 'localhost',
      port: parseInt(process.env.POSTGRES_PORT || '5433', 10),
      user: process.env.POSTGRES_USER || 'kanban_user',
      password: process.env.POSTGRES_PASSWORD || 'kanban_secret_pass',
      name: process.env.POSTGRES_DB || 'kanban_db',
      poolMax: parseInt(process.env.POSTGRES_POOL_MAX || '30', 10),
      poolMin: parseInt(process.env.POSTGRES_POOL_MIN || '5', 10),
    },
    redis: {
      host: process.env.REDIS_HOST || 'localhost',
      port: parseInt(process.env.REDIS_PORT || '6379', 10),
      password: process.env.REDIS_PASSWORD || undefined,
    },
    jwt: {
      secret:
        process.env.JWT_SECRET ||
        'kanban-jwt-access-super-secret-key-production-ready-min-32',
      expiration: process.env.JWT_EXPIRATION || '15m',
      refreshSecret:
        process.env.JWT_REFRESH_SECRET ||
        'kanban-jwt-refresh-super-secret-key-production-ready-min-32',
      refreshExpiration: process.env.JWT_REFRESH_EXPIRATION || '7d',
    },
    ai: {
      provider: (['gemini', 'openai', 'auto'].includes(
        (process.env.AI_PROVIDER || 'auto').toLowerCase(),
      )
        ? (process.env.AI_PROVIDER || 'auto').toLowerCase()
        : 'auto') as 'auto' | 'gemini' | 'openai',
      geminiApiKey: process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, '') || undefined,
      geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
      openaiApiKey: process.env.OPENAI_API_KEY?.trim().replace(/^["']|["']$/g, '') || undefined,
      openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
      openaiBaseUrl: (
        process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1'
      ).replace(/\/+$/, ''),
      timeoutMs: Math.max(
        5000,
        parseInt(process.env.AI_TIMEOUT_MS || '25000', 10) || 25000,
      ),
      maxTokens: Math.max(
        500,
        parseInt(process.env.AI_MAX_TOKENS || '3000', 10) || 3000,
      ),
      tavilyApiKey:
        process.env.TAVILY_API_KEY?.trim().replace(/^["']|["']$/g, '') ||
        undefined,
      webSearchEnabled:
        (process.env.AI_WEB_SEARCH_ENABLED || 'true').toLowerCase() === 'true',
      chatMaxHistory: Math.max(
        4,
        parseInt(process.env.AI_CHAT_MAX_HISTORY || '20', 10) || 20,
      ),
      dailyUserTokenLimit: Math.max(
        1000,
        parseInt(process.env.AI_DAILY_USER_TOKEN_LIMIT || '150000', 10) ||
          150000,
      ),
    },
    codebase: {
      allowedRoots: resolveAllowedCodebaseRoots(nodeEnv),
      maxFiles: Math.max(
        100,
        parseInt(process.env.CODEBASE_MAX_FILES || '4000', 10) || 4000,
      ),
      maxSnapshotFileBytes: Math.max(
        16384,
        parseInt(process.env.CODEBASE_MAX_SNAPSHOT_FILE_BYTES || '204800', 10) ||
          204800,
      ),
      maxDiffBytes: Math.max(
        8192,
        parseInt(process.env.CODEBASE_MAX_DIFF_BYTES || '51200', 10) || 51200,
      ),
      gitTimeoutMs: Math.max(
        2000,
        parseInt(process.env.CODEBASE_GIT_TIMEOUT_MS || '10000', 10) || 10000,
      ),
      snapshotRetentionDays: Math.max(
        7,
        parseInt(process.env.CODEBASE_SNAPSHOT_RETENTION_DAYS || '60', 10) || 60,
      ),
    },
  };
};
