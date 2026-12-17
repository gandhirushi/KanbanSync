export interface AppConfig {
  nodeEnv: string;
  port: number;
  corsOrigin: string;
  frontendUrl: string;
  timezone: string;
  dueDateScheduler: {
    enabled: boolean;
    cron: string;
  };
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user?: string;
    pass?: string;
    from: string;
  };
  database: {
    host: string;
    port: number;
    user: string;
    password: string;
    name: string;
    poolMax?: number;
    poolMin?: number;
  };
  redis: {
    host: string;
    port: number;
    password?: string;
  };
  jwt: {
    secret: string;
    expiration: string;
    refreshSecret: string;
    refreshExpiration: string;
  };
  ai: {
    provider: 'auto' | 'gemini' | 'openai';
    geminiApiKey?: string;
    geminiModel: string;
    openaiApiKey?: string;
    openaiModel: string;
    openaiBaseUrl: string;
    timeoutMs: number;
    maxTokens: number;
    tavilyApiKey?: string;
    webSearchEnabled: boolean;
    chatMaxHistory: number;
    dailyUserTokenLimit: number;
  };
  codebase: {
    allowedRoots: string[];
    maxFiles: number;
    maxSnapshotFileBytes: number;
    maxDiffBytes: number;
    gitTimeoutMs: number;
    snapshotRetentionDays: number;
  };
}
