import { weeklySlots, overlaps } from '../schedule.js';
import { trainingConflict } from '../agents/tutorMatchAgent.js';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getFirebaseAdmin } from '../firebase/admin.js';
import type { AppEnv } from '../config/env.js';
import { getVerifiedActor } from '../middleware/firebaseAuth.js';
import {
  createStableId,
  parentRecordSchema,
  playerRecordSchema,
  tutorRecordSchema,
  matchOfferRecordSchema,
} from '../db/schemas.js';

const id = z.string().regex(/^(PAR|PLR|TUT)-[\w-]{1,90}$/);
const email = z.email().toLowerCase();
const name = z.string().trim().min(2).max(100);
const student = { parent: id, player: id };
const action = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('parent'),
    name,
    email,
    consent: z.literal('yes'),
  }),
  z.object({ role: z.literal('student'), email, ...student }),
  z.object({
    role: z.literal('tutor'),
    name,
    email,
    day: z.enum(['', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']),
    time: z.string(),
    zone: z.string(),
    subject: name,
    link: z.url().startsWith('https://'),
    grades: z.array(z.number().int().min(6).max(12)).min(1),
  }),
  z.object({ role: z.literal('assign'), ...student, tutor: id.nullable() }),
  z.object({
    role: z.literal('session'),
    player: id,
    tutor: id.optional(),
    weeks: z.number().int().min(1).max(8).default(1),
    start: z.iso.datetime(),
    end: z.iso.datetime(),
  }),
]);

export function accounts(env: AppEnv) {
  const router = Router();
  const { auth, firestore: db } = getFirebaseAdmin(env);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  const assignments = db.collection('TutorAssignments');
  router.get('/roster', async (req, res) => {
    const actor = getVerifiedActor(req);
    if (actor?.role !== 'tutor' || !actor.actorId) {
      res.sendStatus(403);
      return;
    }
    const links = await assignments.where('tutor', '==', actor.actorId).get();
    const players = await Promise.all(
      links.docs.map(async (d) => {
        const p = playerRecordSchema.safeParse(
          (await db.collection('Players').doc(d.id).get()).data(),
        );
        if (
          p.success &&
          p.data.parent_id === d.get('parent') &&
          p.data.profile_status === 'ACTIVE' &&
          p.data.consent_status === 'GRANTED'
        )
          return {
            id: d.id,
            name: p.data.first_name,
            grade: p.data.grade,
            eligible: true,
          };
        return null;
      }),
    );
    res.json({
      ok: true,
      data: {
        players: players.filter(Boolean),
        tutors: [],
        parents: [],
        assignments: [],
        sessions: [],
        linked: [],
      },
    });
  });
  router.use((req, res, next) => {
    if (
      req.method === 'POST' &&
      req.path === '/' &&
      getVerifiedActor(req)?.role === 'tutor' &&
      req.body?.role === 'session'
    ) {
      next();
      return;
    }
    if (getVerifiedActor(req)?.role !== 'admin') {
      res.sendStatus(403);
      return;
    }
    next();
  });
  router.get('/', async (_req, res) => {
    const [parents, players, tutors, links, offers, bookings] =
      await Promise.all([
        db.collection('Parents').get(),
        db.collection('Players').get(),
        db.collection('Tutors').get(),
        db.collection('AccountLinks').get(),
        db
          .collection('Match_Offers')
          .where('approval_status', '==', 'PENDING_PARENT_APPROVAL')
          .get(),
        db.collection('Bookings').get(),
      ]);
    res.json({
      ok: true,
      data: {
        assignments: (await assignments.get()).docs.map((d) => ({
          player: d.id,
          tutor: d.get('tutor'),
          parent: d.get('parent'),
        })),
        sessions: [...offers.docs, ...bookings.docs].map((d) => {
          const r = d.data() as Record<string, string>;
          return {
            player: r.player_id,
            tutor: r.tutor_id,
            status: r.booking_status ?? r.approval_status,
            start: r.start_at ?? r.proposed_start,
          };
        }),
        parents: parents.docs.map((d) => ({
          id: d.id,
          name: d.get('parent_name') + ' · ' + d.get('parent_email'),
        })),
        players: players.docs.map((d) => {
          const parsed = playerRecordSchema.safeParse(d.data());
          if (!parsed.success)
            return {
              id: d.id,
              name: 'Profile needs review · ' + d.id,
              eligible: false,
            };
          const p = parsed.data;
          return {
            id: d.id,
            grade: p.grade,
            name: p.first_name,
            parent: p.parent_id,
            eligible:
              p.profile_status === 'ACTIVE' && p.consent_status === 'GRANTED',
          };
        }),
        tutors: tutors.docs
          .filter(
            (d) =>
              d.id !== 'TUT-PREVIEW' && d.get('active_status') === 'ACTIVE',
          )
          .map((d) => ({
            id: d.id,
            grades: d.get('grades_supported'),
            name:
              d.get('tutor_display_name') +
              ' · ' +
              String(d.get('subjects') ?? '') +
              ' · ' +
              d.get('tutor_email'),
          })),
        linked: links.docs.map((d) => d.id),
        provider: env.EMAIL_PROVIDER,
      },
    });
  });
  router.post('/test-mail', async (req, res) => {
    const user = await auth.getUser(getVerifiedActor(req)?.uid ?? '');
    const message = {
      subject: 'Golden Boots | Assessment email test',
      text:
        'Test only. No submission required.\n\n' +
        (env.ASSESSMENT_FORM_URL ?? 'Assessment form link pending setup.') +
        '\n\nGolden Boots Academy',
    };
    if (env.EMAIL_PROVIDER === 'simulated') {
      res.json({
        ok: true,
        data: { id: message.subject + '\n' + message.text },
      });
      return;
    }
    if (!user.email || !user.emailVerified) {
      res
        .status(403)
        .json({ ok: false, error: { message: 'Verify admin email first.' } });
      return;
    }
    await db
      .collection(
        env.EMAIL_PROVIDER !== 'firebase-extension'
          ? 'AcademyOutbox'
          : env.FIREBASE_EMAIL_COLLECTION,
      )
      .add({ state: 'queued', to: [user.email], message });
    res.json({ ok: true, data: { id: 'Queued for your admin inbox.' } });
  });
  router.post('/', async (req, res) => {
    const parsed = action.safeParse(req.body);
    const fail = (message: string) =>
      res.status(400).json({ ok: false, error: { code: 'ACCOUNT', message } });
    if (!parsed.success) {
      fail('Check the fields, consent and IDs. Use an HTTPS meeting link.');
      return;
    }
    const a = parsed.data;
    const actor = getVerifiedActor(req);
    if (
      actor?.role !== 'admin' &&
      (actor?.role !== 'tutor' || a.role !== 'session')
    ) {
      res.sendStatus(403);
      return;
    }
    const by = getVerifiedActor(req)?.uid ?? '';
    const now = new Date().toISOString();
    let uid = '';
    let committed = false;
    try {
      const key =
        'player' in a
          ? a.player
          : createStableId(a.role === 'parent' ? 'PAR' : 'TUT');
      if ('email' in a) {
        const user = await auth.createUser({
          email: a.email,
          disabled: true,
          password: randomBytes(32).toString('hex'),
        });
        uid = user.uid;
        await auth.setCustomUserClaims(uid, {
          app_role: a.role,
          actor_id: key,
        });
      }
      await db.runTransaction(async (tx) => {
        if ('player' in a) {
          const p = playerRecordSchema.parse(
            (await tx.get(db.collection('Players').doc(a.player))).data(),
          );
          const link = await tx.get(assignments.doc(key));
          const parent = a.role === 'session' ? link.get('parent') : a.parent;
          if (!parent || p.parent_id !== parent) throw Error('family');
          const family = parentRecordSchema.parse(
            (await tx.get(db.collection('Parents').doc(parent))).data(),
          );
          if (
            p.player_id !== key ||
            p.parent_id !== parent ||
            family.parent_id !== parent ||
            family.account_status !== 'ACTIVE' ||
            p.profile_status !== 'ACTIVE' ||
            p.consent_status !== 'GRANTED'
          )
            throw Error();
          if (a.role !== 'student') {
            const tutor: string | null =
              a.role === 'assign' ? a.tutor : link.get('tutor');
            if (a.role === 'assign' && !tutor) {
              tx.delete(assignments.doc(key));
              tx.create(db.collection('AccountAudit').doc(), {
                by,
                now,
                key,
                tutor: null,
              });
              return;
            }
            if (
              !tutor ||
              (a.role === 'session' &&
                actor.role === 'admin' &&
                a.tutor !== tutor) ||
              (actor.role === 'tutor' && actor.actorId !== tutor)
            )
              throw Error('assignment');
            const t = tutorRecordSchema.parse(
              (await tx.get(db.collection('Tutors').doc(tutor))).data(),
            );
            if (
              tutor === 'TUT-PREVIEW' ||
              t.tutor_id !== tutor ||
              t.active_status !== 'ACTIVE' ||
              !t.grades_supported.includes(p.grade)
            )
              throw Error('grade');
            if (a.role === 'assign') {
              tx.set(assignments.doc(key), { parent, tutor, by, now });
              tx.create(db.collection('AccountAudit').doc(), {
                by,
                now,
                key,
                tutor,
              });
              return;
            }
            const slots = weeklySlots(a);
            if (
              slots.some((x) =>
                trainingConflict(p.training_slots, x.start, x.end),
              )
            )
              throw Error('clash');
            for (const collection of ['Bookings', 'Match_Offers']) {
              const rows = await tx.get(
                db
                  .collection(collection)
                  .where(
                    collection === 'Bookings'
                      ? 'booking_status'
                      : 'approval_status',
                    'in',
                    collection === 'Bookings'
                      ? ['CONFIRMED', 'RESCHEDULED']
                      : ['PENDING_PARENT_APPROVAL'],
                  ),
              );
              if (rows.docs.some((d) => overlaps(d.data(), slots, key, tutor)))
                throw Error('clash');
            }
            for (const slot of slots) {
              const offer_id = createStableId('OFF');
              tx.create(
                db.collection('Match_Offers').doc(offer_id),
                matchOfferRecordSchema.parse({
                  offer_id,
                  player_id: key,
                  tutor_id: tutor,
                  subject: t.subjects[0],
                  proposed_start: slot.start,
                  proposed_end: slot.end,
                  match_score: 0,
                  match_reason: 'Academy proposal for parent review',
                  approval_status: 'PENDING_PARENT_APPROVAL',
                  expires_at: slot.start,
                }),
              );
              tx.create(db.collection('AccountAudit').doc(), {
                by,
                now,
                offer_id,
                key,
                tutor,
              });
            }
            return;
          }
        } else if (a.role === 'parent') {
          const existing = await tx.get(
            db.collection('Parents').select('parent_email'),
          );
          if (
            existing.docs.some(
              (d) => String(d.get('parent_email')).toLowerCase() === a.email,
            )
          )
            throw Error();
          tx.create(
            db.collection('Parents').doc(key),
            parentRecordSchema.parse({
              parent_id: key,
              parent_name: a.name,
              parent_email: a.email,
              account_status: 'ACTIVE',
              consent_timestamp: now,
              consent_version: 'academy-attested-v1',
            }),
          );
        } else {
          if (a.day) {
            if (!/^([01]\d|2[0-2]):[0-5]\d$/.test(a.time)) throw Error();
            new Intl.DateTimeFormat('en', { timeZone: a.zone });
            const availability_id = createStableId('AVL');
            tx.create(
              db.collection('Tutor_Availability').doc(availability_id),
              {
                availability_id,
                tutor_id: key,
                day_of_week: a.day,
                start_time: a.time,
                end_time:
                  String(Number(a.time.slice(0, 2)) + 1).padStart(2, '0') +
                  a.time.slice(2),
                timezone: a.zone,
              },
            );
          }
          tx.create(
            db.collection('Tutors').doc(key),
            tutorRecordSchema.parse({
              tutor_id: key,
              tutor_display_name: a.name,
              tutor_email: a.email,
              subjects: [a.subject],
              grades_supported: a.grades,
              meeting_link: a.link,
              active_status: 'ACTIVE',
            }),
          );
        }
        tx.create(db.collection('AccountLinks').doc(key), {
          by,
          now,
          uid,
          role: a.role,
        });
      });
      committed = true;
      if (uid) await auth.updateUser(uid, { disabled: false });
      res.json({ ok: true, data: { id: key } });
    } catch (error) {
      if (uid && !committed)
        await auth.deleteUser(uid).catch(() => {
          console.error('Review disabled account', uid);
        });
      const messages: Record<string, string> = {
        clash:
          'A session overlaps training, a booking or a pending request. No dates saved.',
        assignment: 'Select a student assigned to you.',
        grade: 'Choose an active tutor who supports this grade.',
        time: 'Choose a future start and 15–180 minutes.',
        family: 'Check the family and tutor assignment.',
      };
      if (error instanceof Error && messages[error.message]) {
        fail(messages[error.message]!);
        return;
      }
      fail(
        committed
          ? 'Record saved. Review disabled account in Firebase.'
          : (error as { code?: string }).code === 'auth/email-already-exists'
            ? 'Email already registered. Use the existing account.'
            : 'Check consent, active IDs, existing links, grade and schedule conflicts.',
      );
    }
  });
  return router;
}
