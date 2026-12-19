import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { bookingRecordSchema, playerRecordSchema, parentRecordSchema, tutorRecordSchema } from './db/schemas.js';

import { env } from './config/env.js';
const hour = 3600000;

export async function queueDueMail(db: Firestore, collection: string, clock: () => number = Date.now) {
  const sessions = await db.collection('Bookings').where('booking_status','in',['CONFIRMED','RESCHEDULED','COMPLETED']).get();
  for (const session of sessions.docs) {
    try {
      await db.runTransaction(async tx => {
        const booking = bookingRecordSchema.parse((await tx.get(session.ref)).data());
        const now = clock();
        const until = Date.parse(booking.start_at) - now;
        const elapsed = now - Date.parse(booking.end_at);
        const assessment = elapsed >= 0 && elapsed < 24 * hour;
        if (!['CONFIRMED','RESCHEDULED','COMPLETED'].includes(booking.booking_status)) return;
        if (!assessment && (until <= 0 || until > 24 * hour || booking.booking_status === 'COMPLETED')) return;
        const form = env.ASSESSMENT_FORM_URL ?? '';
        if (assessment && !form) return;
        const kind = assessment ? 'assessment' : until <= hour ? 'hour' : 'day';
        const key = createHash('sha256').update([session.id,booking.start_at,kind].join('|')).digest('hex');
        const ref = db.collection(collection).doc('class-' + key);
        if ((await tx.get(ref)).exists) return;
        const player = playerRecordSchema.parse((await tx.get(db.collection('Players').doc(booking.player_id))).data());
        const parent = parentRecordSchema.parse((await tx.get(db.collection('Parents').doc(player.parent_id))).data());
        const tutor = tutorRecordSchema.parse((await tx.get(db.collection('Tutors').doc(booking.tutor_id))).data());
        if (player.consent_status !== 'GRANTED' || player.profile_status !== 'ACTIVE' ||
            parent.account_status !== 'ACTIVE' || tutor.active_status !== 'ACTIVE') return;
        const time = new Date(booking.start_at).toUTCString();
        const message = assessment ? {
          subject: 'Golden Boots | Post-class assessment required | ' + booking.booking_id,
          text: 'Hello ' + tutor.tutor_display_name + ',\n\nPlease complete the assessment for ' + player.first_name +
            ' (' + player.player_id + ') for the session starting ' + time + '.\nClass_Instance_ID: ' + booking.booking_id + '\nCoach_ID: ' + booking.tutor_id + '\nUse your registered tutor Google account.\n' + form +
            '\n\nComplete fitness and sprint fields only when scheduled.\nGolden Boots Academy'
        } : {
          subject: 'Golden Boots | Upcoming class | ' + time,
          text: 'Hello ' + parent.parent_name + ',\n\n' + player.first_name + ' has a class with ' +
            tutor.tutor_display_name + ' at ' + time + '.\nJoin here: ' + tutor.meeting_link
        };
        tx.create(ref, {state:'queued',to:[assessment ? tutor.tutor_email : parent.parent_email], message});
      });
    } catch { console.error('Unable to process class reminder', session.id); }
  }
}
