import { Router } from 'express';
import { env } from '../config/env.js';
import type { ApiSuccess, HealthStatus } from '../types/contracts.js';

export const healthRouter = Router();

function hasUsableValue(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return !normalized.startsWith('replace-with')
    && !normalized.includes('your-n8n-instance.example.com');
}

healthRouter.get('/', (_req, res) => {
  const payload: ApiSuccess<HealthStatus> = {
    ok: true,
    data: {
      service: 'golden-boots-api',
      status: 'healthy',
      phase: 'phase-1-foundation',
      dataAdapter: env.DATA_ADAPTER,
      authMode: env.AUTH_MODE,
      emailProvider: env.EMAIL_PROVIDER,
      integrations: {
        n8nConfigured: hasUsableValue(env.N8N_BASE_URL)
          && hasUsableValue(env.N8N_WEBHOOK_SECRET),
        sheetsConfigured: Boolean(
          env.GOOGLE_SHEET_ID && env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_PRIVATE_KEY,
        ),
        llmConfigured: hasUsableValue(env.LLM_API_KEY),
        firebaseConfigured: Boolean(env.FIREBASE_PROJECT_ID),
        realEmailConfigured: env.EMAIL_PROVIDER !== 'simulated',
      },
    },
    timestamp: new Date().toISOString(),
  };

  res.json(payload);
});
