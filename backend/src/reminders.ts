import {academyEmail} from './comms/academyEmail.js';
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
        const zone=player.training_slots[0]?.timezone??'UTC';
        const format=new Intl.DateTimeFormat('en-GB',{timeZone:zone,dateStyle:'medium',timeStyle:'short'});
        const time=format.format(new Date(booking.start_at))+' – '+format.format(new Date(booking.end_at))+' ('+zone+')';
        const details=['Student: '+player.first_name,'Tutor: '+tutor.tutor_display_name,'Session: '+time];
        const message=academyEmail(assessment?{
          subject:'Golden Boots | Post-class assessment · '+player.first_name,
          text:['Hello '+tutor.tutor_display_name+',','','Please submit one assessment for this session.',...details,'','Class Instance ID: '+booking.booking_id,'Coach ID: '+booking.tutor_id,'Player ID: '+booking.player_id,'','Sign in with your registered tutor Google account.',form,'','Only complete fitness and sprint fields when scheduled.'].join('\n')
        }:{
          subject:'Golden Boots | Upcoming tutoring session · '+player.first_name,
          text:['Hello '+parent.parent_name+',','','Your next tutoring session is coming up.',...details,'',tutor.meeting_link].join('\n')
        });
        tx.create(ref, {state:'queued',to:[assessment ? tutor.tutor_email : parent.parent_email], message});
      });
    } catch { console.error('Unable to process class reminder', session.id); }
  }
}
