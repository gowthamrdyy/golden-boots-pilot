import {cloudJobs} from './cloudJobs.js';
import path from 'node:path';
import { accounts } from './routes/accounts.js';
import cors from 'cors';
import express from 'express';
import { env as defaultEnv, type AppEnv } from './config/env.js';
import { MockDataStoreAdapter, createDb, type GoldenBootsDb } from './db/index.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createApiRouter } from './routes/index.js';
import { getFirebaseAdmin } from './firebase/admin.js';
import { firebaseAuthMiddleware } from './middleware/firebaseAuth.js';

export interface CreateAppOptions {
  db?: GoldenBootsDb;
  env?: AppEnv;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const appEnv = options.env ?? defaultEnv;
  const db = options.db ?? createDb(new MockDataStoreAdapter());
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });
  app.use(
    cors({
      origin: appEnv.APP_BASE_URL,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  if (appEnv.AUTH_MODE === 'firebase') {
    const { auth, firestore } = getFirebaseAdmin(appEnv);
    if(appEnv.EMAIL_PROVIDER==='apps-script') app.use('/api/cloud-jobs',cloudJobs(db,firestore,appEnv));
    app.post('/api/enroll-parent', async (req, res) => {
      try {
        const token = await auth.verifyIdToken((req.header('authorization') ?? '').replace(/^Bearer /i, ''), true);
        const user = await auth.getUser(token.uid);
        const email = user.email?.trim().toLowerCase();
        const input = req.body as Record<string, unknown>;
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        if (!email || !user.emailVerified || !token.email_verified || user.customClaims?.app_role ||
            user.customClaims?.role || name.length < 2 || name.length > 100 || input.consent !== true ||
            appEnv.DATA_ADAPTER !== 'firebase') {
          res.sendStatus(403);
          return;
        }
        const ref = firestore.collection('ParentEnrollments').doc(user.uid);
        const id = await firestore.runTransaction(async tx => {
          const previous = await tx.get(ref);
          if (previous.exists) {
            if (previous.get('email') !== email) throw new Error('Review required');
            return String(previous.get('parent_id'));
          }
          const parents = firestore.collection('Parents');
          const snapshot = await tx.get(parents.select('parent_email'));
          if (snapshot.docs.some(doc => String(doc.get('parent_email')).trim().toLowerCase() === email)) throw new Error('Review required');
          const parent_id = 'PAR-' + parents.doc().id;
          tx.create(parents.doc(parent_id), {parent_id, parent_email:email, parent_name:name,
            consent_timestamp:new Date().toISOString(), consent_version:'family-v1', account_status:'ACTIVE'});
          tx.create(ref, {email, parent_id});
          return parent_id;
        });
        await auth.setCustomUserClaims(user.uid, {...user.customClaims, app_role:'parent', actor_id:id});
        res.sendStatus(204);
      } catch {
        res.sendStatus(409);
      }
    });
    app.use('/api', firebaseAuthMiddleware(auth, db));
    if (appEnv.DATA_ADAPTER === 'firebase') app.use('/api/accounts', accounts(appEnv));
  }

  app.use('/api', createApiRouter(db, appEnv));

  const web=process.env.WEB_DIST;
  if(web){
    app.use(express.static(path.resolve(web)));
    app.get(['/', '/parent','/student','/tutor','/control-center','/control-center/pitch','/coach-assessment'],(_req,res)=>{
      res.sendFile(path.resolve(web,'index.html'));
    });
  }
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
