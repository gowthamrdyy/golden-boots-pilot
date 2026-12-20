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
let state='Connecting to Firebase',delay=30000;
async function work() {
  try {
    if (Date.now() > until - 90000) {
      const now = Date.now();
      if (!(await renew(firestore, owner))) {
        state='Another worker is active';console.log(state);
        return;
      }
      until = now + 165000;
    }
    state='Local scheduler active';delay=30000;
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
    const quota=(e as {code?:number}).code===8
    state=quota?'Firestore quota reached. Automatic retry pending.':'Worker connection unavailable. Retrying.'
    delay=quota?300000:60000
    console.error(
      'Worker retry pending',
      (e as { code?: string }).code ?? 'configuration or connection error',
    );
  } finally {
    setTimeout(() => void work(), delay);
  }
}
import express from 'express'
const local=express()
local.get('/automation-status',(_req,res)=>{res.set('Cache-Control','no-store').json({state,localLease:Date.now()<until,lastReminderScan:lastScan?new Date(lastScan).toISOString():null,lastAgentCheck:lastAgents?new Date(lastAgents).toISOString():null})})
local.use(createApp({db,env}))
local.listen(3017, '127.0.0.1', () => {
  console.log('Academy http://127.0.0.1:3017');
  void work();
});
