import assert from 'node:assert/strict';
import { test } from 'node:test';
import express from 'express';
import { once } from 'node:events';
import { createCoachAssessmentRouter } from '../src/routes/coachAssessment.js';
import { createDb, MockDataStoreAdapter } from '../src/db/index.js';
import { env } from '../src/config/env.js';
import { errorHandler } from '../src/middleware/errorHandler.js';

test('Verified form delivery checks assignment, accepts blank scores and deduplicates', async () => {
  const db = createDb(new MockDataStoreAdapter());
  const secret = 'synthetic-test-only-secret-123456789';
  const body = {
    class_instance_id: 'BKG-001',
    class_id: 'C1',
    class_date: '2026-01-01',
    coach_id: 'TUT-001',
    coach_name: 'Tutor',
    team_id: 'T1',
    player_id: 'PLR-001',
    player_name: 'Test',
    attendance_status: 'Present',
    passing: null,
    respondent_email: 't@example.org',
  };
  db.bookings.getById = async (id) =>
    id === body.class_instance_id
      ? {
          booking_id: id,
          offer_id: 'OFF-001',
          player_id: body.player_id,
          tutor_id: body.coach_id,
          booking_status: 'COMPLETED',
          start_at: '2026-01-01T00:00:00Z',
          end_at: '2026-01-01T01:00:00Z',
          parent_approval_at: '2025-12-31T00:00:00Z',
        }
      : null;
  db.tutors.getById = async () =>
    ({
      active_status: 'ACTIVE',
      tutor_email: body.respondent_email,
      tutor_display_name: 'Tutor',
    }) as any;
  const app = express();
  app.use(
    express.json(),
    createCoachAssessmentRouter(db, {
      ...env,
      DATA_ADAPTER: 'firebase',
      COACH_ASSESSMENT_WEBHOOK_SECRET: secret,
    }),
    errorHandler,
  );
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const addr = server.address();
    assert(addr && typeof addr === 'object');
    const send = (changes = {}, key = secret) =>
      fetch('http://127.0.0.1:' + addr.port + '/submission', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-gb-assessment-secret': key,
        },
        body: JSON.stringify({ ...body, ...changes }),
      });
    assert.equal((await send({}, 'wrong')).status, 401);
    assert.equal(
      (await send({ respondent_email: 'wrong@example.org' })).status,
      403,
    );
    assert.equal((await send({ player_id: 'PLR-002' })).status, 403);
    assert.equal((await send()).status, 201);
    assert.equal((await (await send()).json()).duplicate, true);
  } finally {
    server.close();
  }
});
