import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import type { AppEnv } from '../config/env.js';

export function getFirebaseAdmin(appEnv: AppEnv) {
  if (!appEnv.FIREBASE_PROJECT_ID) {
    throw new Error('FIREBASE_PROJECT_ID is required for Firebase integrations');
  }
  const existing = getApps().find((app) => app.name === 'golden-boots');
  if (existing) {
    return { app: existing, auth: getAuth(existing), firestore: getFirestore(existing) };
  }

  let credential;
  if (appEnv.FIREBASE_SERVICE_ACCOUNT_JSON) {
    let serviceAccount: Record<string, unknown>;
    try {
      serviceAccount = JSON.parse(appEnv.FIREBASE_SERVICE_ACCOUNT_JSON) as Record<string, unknown>;
    } catch {
      throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON');
    }
    credential = cert(serviceAccount);
  } else {
    credential = applicationDefault();
  }

  const app = initializeApp({
    credential,
    projectId: appEnv.FIREBASE_PROJECT_ID,
  }, 'golden-boots');
  return { app, auth: getAuth(app), firestore: getFirestore(app) };
}
