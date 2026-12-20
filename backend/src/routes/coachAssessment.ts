/**
 * Coach Assessment routes
 *
 * POST /api/coach-assessment/submission
 *   Called by Code.gs onAssessmentSubmit via UrlFetchApp after each form response.
 *   Accepts the full form values, persists them, writes an agent log entry visible in the
 *   Agent Control Center (/api/agents/status and /api/agents/logs), and returns a
 *   structured acknowledgement the Apps Script logs.
 *
 * GET  /api/coach-assessment/submissions   — dashboard submission list
 * GET  /api/coach-assessment/summary       — per-player aggregated summary
 * GET  /api/coach-assessment/players       — pilot player roster
 * POST /api/coach-assessment/reset         — clear submissions (dev / re-test only)
 */

import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { createStableId } from '../db/index.js';
import type { AppEnv } from '../config/env.js';
import type { GoldenBootsDb } from '../db/index.js';
import { sanitizeErrorMessage } from '../events/agentLogger.js';
import { createEventEnvelope } from '../events/envelope.js';
import { HttpError } from '../middleware/errorHandler.js';
import { assertAdminActor } from '../middleware/auth.js';

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const submissionSchema = z.object({
  class_instance_id: z.string().min(1),
  class_id: z.string().min(1),
  class_date: z.string().min(1),
  coach_id: z.string().min(1),
  coach_name: z.string().min(1),
  team_id: z.string().min(1),
  player_id: z.string().min(1),
  player_name: z.string().min(1),
  attendance_status: z.enum(['Present', 'Absent', 'Late', 'Excused']),
  effort: z.string().optional(),
  discipline_focus: z.string().optional(),
  passing: z.string().optional(),
  dribbling: z.string().optional(),
  shooting: z.string().optional(),
  ball_control: z.string().optional(),
  strengths_observed: z.string().optional(),
  areas_to_improve: z.string().optional(),
  coach_comments: z.string().optional(),
  fitness_test_due: z.enum(['Yes', 'No']).optional(),
  fitness_test_name: z.string().optional(),
  fitness_result: z.string().optional(),
  sprint_test_due: z.enum(['Yes', 'No']).optional(),
  sprint_distance_m: z.string().optional(),
  sprint_time_seconds: z.string().optional(),
  submitted_at: z.iso.datetime({ offset: true }).optional(),
});

export type CoachSubmission = z.infer<typeof submissionSchema> & {
  id: string;
  received_at: string;
  technical_average: number | null;
};

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// Persistence helpers
// ---------------------------------------------------------------------------

function fromRecord(payloadJson: string): CoachSubmission {
  return JSON.parse(payloadJson) as CoachSubmission;
}

function matchesWebhookSecret(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const providedBytes = Buffer.from(provided);
  const expectedBytes = Buffer.from(expected);
  return providedBytes.length === expectedBytes.length && timingSafeEqual(providedBytes, expectedBytes);
}

function calcTechAverage(s: z.infer<typeof submissionSchema>): number | null {
  const vals = [s.passing, s.dribbling, s.shooting, s.ball_control]
    .map((v) => (v ? Number(v) : NaN))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
  return vals.length > 0
    ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100
    : null;
}

// ---------------------------------------------------------------------------
// Router factory — receives db so submissions can be logged to agent_logs
// ---------------------------------------------------------------------------

export function createCoachAssessmentRouter(db: GoldenBootsDb, appEnv: AppEnv): Router {
  const router = Router();

  /** POST /api/coach-assessment/submission — called by Code.gs */
  router.post('/submission', (req, res, next) => {
    void (async () => {
      try {
        if (!appEnv.COACH_ASSESSMENT_WEBHOOK_SECRET) {
          throw new HttpError(503, 'ASSESSMENT_WEBHOOK_NOT_CONFIGURED', 'Coach assessment webhook is not configured.');
        }
        if (!matchesWebhookSecret(req.header('x-gb-assessment-secret'), appEnv.COACH_ASSESSMENT_WEBHOOK_SECRET)) {
          throw new HttpError(401, 'UNAUTHORIZED_WEBHOOK', 'Coach assessment webhook authentication failed.');
        }
        const input = z.record(z.string(), z.unknown()).safeParse(req.body);
        const parsed = submissionSchema.safeParse(input.success
          ? Object.fromEntries(Object.entries(input.data).filter(([, v]) => v !== null))
          : null);
        if (!parsed.success) {
          throw new HttpError(
            400,
            'INVALID_SUBMISSION',
            parsed.error.issues.map((i) => i.message).join('; '),
          );
        }
        const data = parsed.data;

        if (appEnv.DATA_ADAPTER === 'firebase') {
          const sender = z.string().trim().pipe(z.email()).safeParse(input.data?.respondent_email);
          data.class_instance_id=data.class_instance_id.trim();
          data.coach_id=data.coach_id.trim();
          data.player_id=data.player_id.trim();
          if(!sender.success)throw new HttpError(400,'INVALID_EMAIL','Enable verified email collection and sign in as the assigned tutor.');
          if (!/^BKG-[a-zA-Z0-9_-]+$/.test(data.class_instance_id)) {
            throw new HttpError(400, 'INVALID_FORM', 'Enter the BKG- booking reference from the tutor email in Class Instance ID.');
          }
          const booking = await db.bookings.getById(data.class_instance_id);
          const tutor = booking && await db.tutors.getById(booking.tutor_id);
          if (!booking || !tutor || tutor.active_status !== 'ACTIVE' ||
              tutor.tutor_email.toLowerCase() !== sender.data.toLowerCase() ||
              booking.tutor_id !== data.coach_id || booking.player_id !== data.player_id ||
              !['CONFIRMED','RESCHEDULED','COMPLETED'].includes(booking.booking_status) ||
              Date.parse(booking.end_at) > Date.now()) {
            throw new HttpError(403, 'INVALID_ASSIGNMENT', 'Assessment does not match a finished class.');
          }
          data.coach_name = tutor.tutor_display_name;
        }

        // Duplicate prevention: one per class_instance_id + player_id
        const existing = await db.coachAssessments.findByClassAndPlayer(
          data.class_instance_id,
          data.player_id,
        );
        if (existing) {
          const existingRecord = fromRecord(existing.payload_json);
          // Ensure the duplicate is observably newer than the original even when both
          // submissions happen in the same clock millisecond.
          const duplicateTimestamp = new Date(Math.max(
            Date.now(),
            new Date(existingRecord.received_at).getTime() + 1,
          )).toISOString();
          // Log duplicate to agent_logs so the control center shows it
          const dupEnvelope = createEventEnvelope({
            eventName: 'COACH_ASSESSMENT_SUBMITTED',
            playerId: data.player_id,
            payload: { class_instance_id: data.class_instance_id, duplicate: true },
          });
          await db.agentLogs.create({
            execution_id: createStableId('EXE'),
            agent_name: 'Coach Agent',
            event_name: 'COACH_ASSESSMENT_SUBMITTED',
            player_id: data.player_id,
            correlation_id: dupEnvelope.correlation_id,
            status: 'SKIPPED_DUPLICATE',
            started_at: duplicateTimestamp,
            completed_at: duplicateTimestamp,
            output_ref: `evt:${dupEnvelope.event_id}|ref:${existingRecord.id}`,
            error_summary: 'Duplicate submission skipped.',
          });

          res.json({
            ok: true,
            duplicate: true,
            id: existingRecord.id,
            message: 'Duplicate submission skipped.',
            timestamp: new Date().toISOString(),
          });
          return;
        }

        // Build the submission record
        const record: CoachSubmission = {
          ...data,
          id: `SUB-${randomUUID().slice(0, 8).toUpperCase()}`,
          received_at: new Date().toISOString(),
          technical_average: calcTechAverage(data),
        };

        // Create event envelope — player_id is the submission's player_id
        const envelope = createEventEnvelope({
          eventName: 'COACH_ASSESSMENT_SUBMITTED',
          playerId: data.player_id,
          payload: {
            class_instance_id: data.class_instance_id,
            player_name: data.player_name,
            attendance_status: data.attendance_status,
          },
        });

        // Log Coach Agent: form submission received and stored
        const coachLog = await db.agentLogs.create({
          execution_id: createStableId('EXE'),
          agent_name: 'Coach Agent',
          event_name: 'COACH_ASSESSMENT_SUBMITTED',
          player_id: data.player_id,
          correlation_id: envelope.correlation_id,
          status: 'SUCCESS',
          started_at: record.received_at,
          completed_at: new Date().toISOString(),
          output_ref: `evt:${envelope.event_id}|ref:${record.id}`,
          error_summary: '',
        });

        // Compute technical average for the Performance Agent log
        const techAvg = record.technical_average;

        // Log Performance Agent: player record updated from submission
        const hash = createHash('sha256')
          .update(`${data.class_instance_id}:${data.player_id}`)
          .digest('hex')
          .slice(0, 12)
          .toUpperCase();
        await db.coachAssessments.create({
          assessment_id: `CAS-${hash}`,
          class_instance_id: data.class_instance_id,
          player_id: data.player_id,
          submitted_at: record.submitted_at ?? record.received_at,
          received_at: record.received_at,
          payload_json: JSON.stringify(record),
        });

        await db.agentLogs.create({
          execution_id: createStableId('EXE'),
          agent_name: 'Performance Agent',
          event_name: 'PERFORMANCE_REPORT_CREATED',
          player_id: data.player_id,
          correlation_id: envelope.correlation_id,
          status: 'SUCCESS',
          started_at: coachLog.completed_at,
          completed_at: new Date().toISOString(),
          output_ref: `evt:${envelope.event_id}|ref:RPT-${record.id}`,
          error_summary: '',
        });

        res.status(201).json({
          ok: true,
          duplicate: false,
          id: record.id,
          player_id: record.player_id,
          technical_average: techAvg,
          timestamp: record.received_at,
        });
      } catch (err) {
        // Log failure to agent_logs so the control center shows it
        const errMsg = sanitizeErrorMessage(err);
        const body = req.body as Record<string, unknown> | undefined;
        const playerId =
          typeof body?.player_id === 'string' && body.player_id ? body.player_id : 'UNKNOWN';
        const failEnvelope = createEventEnvelope({
          eventName: 'COACH_ASSESSMENT_SUBMITTED',
          playerId,
          payload: { error: errMsg },
        });
        await db.agentLogs.create({
          execution_id: createStableId('EXE'),
          agent_name: 'Coach Agent',
          event_name: 'COACH_ASSESSMENT_SUBMITTED',
          player_id: playerId,
          correlation_id: failEnvelope.correlation_id,
          status: 'FAILED',
          started_at: new Date().toISOString(),
          completed_at: new Date().toISOString(),
          output_ref: `evt:${failEnvelope.event_id}`,
          error_summary: errMsg,
        });
        next(err);
      }
    })();
  });

  /** GET /api/coach-assessment/submissions — dashboard data */
  router.get('/submissions', (req, res, next) => {
    try { assertAdminActor(req); } catch (error) { next(error); return; }
    void db.coachAssessments.list().then((rows) => {
      const data = rows.map((row) => fromRecord(row.payload_json));
      res.json({ ok: true, data, total: data.length, timestamp: new Date().toISOString() });
    }).catch(next);
  });

  /** GET /api/coach-assessment/players — pilot player list */
  router.get('/players', (req, res, next) => {
    try { assertAdminActor(req); } catch (error) { next(error); return; }
    void db.coachAssessments.list().then((rows) => {
      const players = Array.from(new Map(rows.map((row) => {
        const record = fromRecord(row.payload_json);
        return [record.player_id, { id: record.player_id, name: record.player_name }];
      })).values());
      res.json({ ok: true, data: players, timestamp: new Date().toISOString() });
    }).catch(next);
  });

  /** GET /api/coach-assessment/summary — per-player aggregated summary */
  router.get('/summary', (req, res, next) => {
    try { assertAdminActor(req); } catch (error) { next(error); return; }
    void db.coachAssessments.list().then((rows) => {
      const submissions = rows.map((row) => fromRecord(row.payload_json));
      const byPlayer = new Map<string, CoachSubmission[]>();
      for (const s of submissions) {
      const bucket = byPlayer.get(s.player_id) ?? [];
      bucket.push(s);
      byPlayer.set(s.player_id, bucket);
      }
      const summary = Array.from(byPlayer.entries()).flatMap(([playerId, subs]) => {
      const latest = subs[subs.length - 1];
      if (!latest) return [];
      const techVals = subs
        .map((s) => s.technical_average)
        .filter((v): v is number => v !== null);
      return [
        {
          player_id: playerId,
          player_name: latest.player_name,
          submissions: subs.length,
          latest_attendance: latest.attendance_status,
          latest_effort: latest.effort ?? null,
          avg_technical: techVals.length
            ? Math.round(
                (techVals.reduce((a, b) => a + b, 0) / techVals.length) * 100,
              ) / 100
            : null,
          latest_fitness: latest.fitness_result ?? null,
          latest_submission: latest.received_at,
        },
      ];
      });
      res.json({ ok: true, data: summary, timestamp: new Date().toISOString() });
    }).catch(next);
  });

  return router;
}
