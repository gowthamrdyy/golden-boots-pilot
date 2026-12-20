import assert from 'node:assert/strict';
import express from 'express';
import { test } from 'node:test';
import { getFirebaseAdmin } from '../src/firebase/admin.js';
import { accounts } from '../src/routes/accounts.js';
import { firebaseAuthMiddleware } from '../src/middleware/firebaseAuth.js';
test('admin assignment, restricted roster, weekly requests and duplicate rejection', async () => {
  const env = { FIREBASE_PROJECT_ID: 'demo-synthetic' } as any;
  const { firestore: f, auth } = getFirebaseAdmin(env);
  const rows: any = {
    'Parents/PAR-1': {
      parent_name: 'Test',
      parent_id: 'PAR-1',
      parent_email: 'p@example.com',
      consent_timestamp: new Date().toISOString(),
      consent_version: '1',
      account_status: 'ACTIVE',
    },
    'Players/PLR-1': {
      parent_id: 'PAR-1',
      player_id: 'PLR-1',
      first_name: 'Test',
      grade: 7,
      football_level: 'DEVELOPMENT',
      training_slots: [
        { day: 'MON', start_time: '01:00', end_time: '02:00', timezone: 'UTC' },
      ],
      weak_subjects: ['Math'],
      strong_subjects: [],
      consent_status: 'GRANTED',
      profile_status: 'ACTIVE',
    },
    'Tutors/TUT-1': {
      tutor_id: 'TUT-1',
      tutor_display_name: 'Test',
      active_status: 'ACTIVE',
      tutor_email: 't@example.org',
      subjects: ['Math'],
      grades_supported: [7],
      meeting_link: 'https://example.org',
    },
  };
  const doc = (path: string) => ({
    path,
    id: path.split('/')[1],
    get: (k: string) => rows[path]?.[k],
    data: () => rows[path],
  });
  f.collection = ((c: string) => ({
    doc: (id: string) => {
      const d = doc(c + '/' + id);
      return { ...d, get: async () => d };
    },
    where: (k: string, op: string, v: any) => ({
      get: async () => ({
        docs: Object.keys(rows)
          .filter(
            (x) =>
              x.startsWith(c + '/') &&
              (op === 'in' ? v.includes(rows[x][k]) : v === rows[x][k]),
          )
          .map(doc),
      }),
    }),
  })) as any;
  f.runTransaction = (async (fn) =>
    fn({
      get: (d) => d.get(),
      set: (d, r) => (rows[d.path] = r),
      create: (d, r) => (rows[d.path] = r),
    })) as any;
  auth.verifyIdToken = async (uid) =>
    ({
      uid,
      app_role: uid === 'admin' ? 'admin' : 'tutor',
      actor_id: uid,
      email: 't@example.org',
    }) as any;
  const app = express();
  app.use(
    express.json(),
    firebaseAuthMiddleware(auth, {
      tutors: { getById: async () => rows['Tutors/TUT-1'] },
    } as any),
    accounts(env),
  );
  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const call = (who: string, body?: any) =>
      fetch(
        'http://127.0.0.1:' +
          (server.address() as any).port +
          (body ? '/' : '/roster'),
        {
          method: body ? 'POST' : 'GET',
          headers: {
            Authorization: 'Bearer ' + who,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body),
        },
      );
    const link = {
      role: 'assign',
      player: 'PLR-1',
      parent: 'PAR-1',
      tutor: 'TUT-1',
    };
    assert.equal((await call('TUT-1', link)).status, 403);
    assert.equal((await call('admin', link)).status, 200);
    assert.equal((await (await call('TUT-2')).json()).data.players.length, 0);
    assert.equal((await (await call('TUT-1')).json()).data.players.length, 1);
    const body = {
      role: 'session',
      player: 'PLR-1',
      weeks: 3,
      start: '2099-01-01T12:00:00Z',
      end: '2099-01-01T13:00:00Z',
    };
    assert.equal((await call('TUT-2', body)).status, 400);
    assert.equal((await call('TUT-1', body)).status, 200);
    assert.equal((await call('TUT-1', body)).status, 400);
    assert.equal(
      Object.values(rows).filter(
        (r: any) => r.approval_status === 'PENDING_PARENT_APPROVAL',
      ).length,
      3,
    );
  } finally {
    server.close();
  }
});
