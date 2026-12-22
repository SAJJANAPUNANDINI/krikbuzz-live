import path from 'node:path';
import crypto from 'node:crypto';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });

const rawSecret = process.env.JWT_SECRET;
const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!rawSecret || rawSecret.includes('change-me'))) {
  throw new Error('JWT_SECRET must be set to a strong random value in production');
}

export const config = {
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  sqlitePath: process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data/krikbuzz.db'),
  jwtSecret: rawSecret || `krikbuzz-dev-${crypto.createHash('sha256').update(process.cwd()).digest('hex').slice(0, 24)}`,
  tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 60 * 60 * 24 * 7),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'AdminChangeMe!2026',
  adminName: process.env.ADMIN_NAME || 'Match Admin',
  simulatorEnabled: (process.env.SIMULATOR_ENABLED ?? 'true').toLowerCase() !== 'false',
  simulatorIntervalMs: Math.max(500, Number(process.env.SIMULATOR_INTERVAL_MS || 2500)),
  simulatorOversPerInnings: Math.max(2, Math.min(20, Number(process.env.SIMULATOR_OVERS_PER_INNINGS || 20))),
  simulatorPauseMs: Number(process.env.SIMULATOR_PAUSE_MS || 12000),
  redisUrl: process.env.REDIS_URL || '',
  llmProvider: (process.env.LLM_PROVIDER || 'auto').toLowerCase(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.0-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqModel: process.env.GROQ_MODEL || 'llama-3.1-8b-instant',
  openRouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openRouterModel: process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiBaseUrl: (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  llmTimeoutMs: Number(process.env.LLM_TIMEOUT_MS || 4500),
  corsOrigin: process.env.CORS_ORIGIN || '*',
  clientDistDir: path.resolve(process.cwd(), '../client/dist'),
  instanceId: process.env.INSTANCE_ID || `node-${process.pid}-${crypto.randomBytes(2).toString('hex')}`,
};
