import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { getFirebaseAdmin } from './firebase/admin.js';
import { createConfiguredDb } from './db/index.js';
import { runAcademyJobs } from './academyJobs.js';
import { queueDueMail } from './reminders.js';
import { startSmtp } from './smtp.js';
import {
  configureDefaultMailer,
  FirebaseExtensionMailer,
} from './comms/mailer.js';
import { claimAgents, renew } from './scheduler.js';
import { createApp } from './app.js';
if (
  env.DATA_ADAPTER !== 'firebase' ||
  env.AUTH_MODE !== 'firebase' ||
  env.EMAIL_PROVIDER !== 'smtp' ||
  env.FIREBASE_PROJECT_ID !== 'goldenbootsss' ||
  !env.ASSESSMENT_FORM_URL
)
  throw Error('Check local Firebase, Gmail and assessment settings.');
const db = await createConfiguredDb(env);
const { firestore } = getFirebaseAdmin(env);
configureDefaultMailer(new FirebaseExtensionMailer(firestore, 'AcademyOutbox'));
const owner = randomUUID();
let until = 0,
  active = false,
  lastAgents = 0,
  lastScan = 0;
async function work() {
  try {
    if (Date.now() > until - 90000) {
      const now = Date.now();
      if (!(await renew(firestore, owner))) {
        console.log('Another worker is active. Waiting.');
        return;
      }
      until = now + 165000;
    }
    if (!active) {
      startSmtp(firestore, () => Date.now() < until);
      active = true;
      console.log('Local Gmail queue active');
    }
    if (Date.now() - lastScan > 240000) {
      await queueDueMail(firestore, 'AcademyOutbox');
      lastScan = Date.now();
      console.log('Reminder scan complete', new Date().toISOString());
    }
    if (Date.now() - lastAgents > 300000) {
      if (await claimAgents(firestore)) {
        console.log('Running scheduled agents');
        await runAcademyJobs(db, env);
      }
      lastAgents = Date.now();
    }
  } catch (e) {
    console.error(
      'Worker retry pending',
      (e as { code?: string }).code ?? 'configuration or connection error',
    );
  } finally {
    setTimeout(() => void work(), 30000);
  }
}
createApp({ db, env }).listen(3017, '127.0.0.1', () => {
  console.log('Academy http://127.0.0.1:3017');
  void work();
});
