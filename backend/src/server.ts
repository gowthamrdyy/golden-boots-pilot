import { startAcademyJobs } from './academyJobs.js';
import { startSmtp } from './smtp.js';
import { queueDueMail } from './reminders.js';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { createConfiguredDb } from './db/index.js';
import { configureDefaultMailer, FirebaseExtensionMailer } from './comms/mailer.js';
import { getFirebaseAdmin } from './firebase/admin.js';

async function startServer(): Promise<void> {
  const db = await createConfiguredDb(env);
  if (env.EMAIL_PROVIDER !== 'simulated') {
    const { firestore } = getFirebaseAdmin(env);
    const collection = env.EMAIL_PROVIDER !== 'firebase-extension' ? 'AcademyOutbox' : env.FIREBASE_EMAIL_COLLECTION;
    if(env.EMAIL_PROVIDER==='smtp') startSmtp(firestore);
    const run = async () => {
      try { await queueDueMail(firestore, collection); }
      catch { console.error('Class reminder scan failed'); }
      finally { setTimeout(() => { void run(); }, 300000).unref(); }
    };
    if(env.EMAIL_PROVIDER!=='apps-script') void run();
    configureDefaultMailer(new FirebaseExtensionMailer(firestore, collection));
  }
  const app = createApp({ db, env });

  app.listen(Number(process.env.PORT ?? env.API_PORT), () => {
    if(env.EMAIL_PROVIDER!=='apps-script' && env.DATA_ADAPTER==='firebase' && env.AUTH_MODE==='firebase')startAcademyJobs(db,env);
    console.log(
      `[golden-boots-api] listening on http://localhost:${String(env.API_PORT)} (adapter=${env.DATA_ADAPTER})`,
    );
  });
}

startServer().catch((err: unknown) => {
  console.error('[golden-boots-api] failed to start:', err instanceof Error ? err.message : err);
  process.exit(1);
});
