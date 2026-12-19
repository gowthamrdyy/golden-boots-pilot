import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load root .env if present (local development); production injects env vars directly.
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

function stripExampleConfig(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith('replace-with') || normalized.includes('your-n8n-instance.example.com')) {
    return undefined;
  }
  return value;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    APP_BASE_URL: z.url().default('http://localhost:5173'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    APP_SESSION_SECRET: z
      .string()
      .min(16, 'APP_SESSION_SECRET must be at least 16 characters when provided')
      .default('dev-only-session-secret-change-me'),
    DATA_ADAPTER: z.enum(['mock', 'sheets', 'firebase']).default('mock'),
    AUTH_MODE: z.enum(['mock', 'firebase']).default('mock'),
    EMAIL_PROVIDER: z.enum(['simulated', 'smtp', 'apps-script', 'firebase-extension']).default('simulated'),
    FIREBASE_PROJECT_ID: z.preprocess(stripExampleConfig, z.string().trim().min(1).optional()),
    FIREBASE_SERVICE_ACCOUNT_JSON: z.preprocess(stripExampleConfig, z.string().min(1).optional()),
    FIREBASE_EMAIL_COLLECTION: z.string().trim().min(1).default('mail'),
    N8N_BASE_URL: z.preprocess(stripExampleConfig, z.url().optional()),
    N8N_WEBHOOK_SECRET: z.preprocess(stripExampleConfig, z.string().min(1).optional()),
    SCHEDULER_SECRET: z.string().min(32).optional(),
    ASSESSMENT_FORM_URL: z.string().regex(/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/viewform$/).optional(),
    COACH_ASSESSMENT_WEBHOOK_SECRET: z.preprocess(stripExampleConfig, z.string().min(24).optional()),
    GOOGLE_SHEET_ID: z.preprocess(stripExampleConfig, z.string().min(1).optional()),
    GOOGLE_SERVICE_ACCOUNT_EMAIL: z.preprocess(stripExampleConfig, z.email().optional()),
    GOOGLE_PRIVATE_KEY: z.preprocess(stripExampleConfig, z.string().min(1).optional()),
    LLM_PROVIDER: z.enum(['gemini', 'openai', 'groq']).default('gemini'),
    LLM_API_KEY: z.preprocess(stripExampleConfig, z.string().min(1).optional()),
  })
  .superRefine((data, ctx) => {
    if (data.DATA_ADAPTER === 'sheets') {
      if (!data.GOOGLE_SHEET_ID) {
        ctx.addIssue({
          code: 'custom',
          path: ['GOOGLE_SHEET_ID'],
          message: 'GOOGLE_SHEET_ID is required when DATA_ADAPTER=sheets',
        });
      }
      if (!data.GOOGLE_SERVICE_ACCOUNT_EMAIL) {
        ctx.addIssue({
          code: 'custom',
          path: ['GOOGLE_SERVICE_ACCOUNT_EMAIL'],
          message: 'GOOGLE_SERVICE_ACCOUNT_EMAIL is required when DATA_ADAPTER=sheets',
        });
      }
      if (!data.GOOGLE_PRIVATE_KEY) {
        ctx.addIssue({
          code: 'custom',
          path: ['GOOGLE_PRIVATE_KEY'],
          message: 'GOOGLE_PRIVATE_KEY is required when DATA_ADAPTER=sheets',
        });
      }
    }

    if ((data.DATA_ADAPTER === 'firebase' || data.AUTH_MODE === 'firebase' ||
        data.EMAIL_PROVIDER !== 'simulated') && !data.FIREBASE_PROJECT_ID) {
      ctx.addIssue({
        code: 'custom',
        path: ['FIREBASE_PROJECT_ID'],
        message: 'FIREBASE_PROJECT_ID is required for Firebase data, authentication, or email',
      });
    }
    if (data.EMAIL_PROVIDER !== 'simulated' && data.DATA_ADAPTER !== 'firebase') {
      ctx.addIssue({
        code: 'custom',
        path: ['DATA_ADAPTER'],
        message: 'EMAIL_PROVIDER=firebase-extension requires DATA_ADAPTER=firebase',
      });
    }

    if (data.NODE_ENV === 'production' && data.APP_SESSION_SECRET === 'dev-only-session-secret-change-me') {
      ctx.addIssue({
        code: 'custom',
        path: ['APP_SESSION_SECRET'],
        message: 'A real APP_SESSION_SECRET is required in production',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  if (rawEnv.RENDER_EXTERNAL_URL && !rawEnv.APP_BASE_URL) rawEnv = {...rawEnv,APP_BASE_URL:rawEnv.RENDER_EXTERNAL_URL};
  const normalized = Object.fromEntries(
    Object.entries(rawEnv).map(([k, v]) => [k, v === '' ? undefined : v]),
  );
  const parsed = envSchema.safeParse(normalized);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

export const env = loadEnv();
