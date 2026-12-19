import { trainingConflict } from '../agents/tutorMatchAgent.js';
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { getFirebaseAdmin } from '../firebase/admin.js';
import type { AppEnv } from '../config/env.js';
import { getVerifiedActor } from '../middleware/firebaseAuth.js';
import { createStableId, parentRecordSchema, playerRecordSchema, tutorRecordSchema, matchOfferRecordSchema } from '../db/schemas.js';

const id = z.string().regex(/^(PAR|PLR|TUT)-[\w-]{1,90}$/);
const email = z.email().toLowerCase();
const name = z.string().trim().min(2).max(100);
const student = {parent:id,player:id};
const action = z.discriminatedUnion('role',[
  z.object({role:z.literal('parent'),name,email,consent:z.literal('yes')}),
  z.object({role:z.literal('student'),email,...student}),
  z.object({role:z.literal('tutor'),name,email,day:z.enum(['','MON','TUE','WED','THU','FRI','SAT','SUN']),time:z.string(),zone:z.string(),subject:name,link:z.url().startsWith('https://'),grades:z.array(z.number().int().min(6).max(12)).min(1)}),
  z.object({role:z.literal('session'),...student,tutor:id,start:z.iso.datetime(),end:z.iso.datetime()})
]);

export function accounts(env: AppEnv) {
  const router = Router();
  const {auth,firestore:db} = getFirebaseAdmin(env);
  router.use((req,res,next)=>{
    if (getVerifiedActor(req)?.role !== 'admin') {res.sendStatus(403);return;}
    next();
  });
  router.get('/',async (_req,res)=>{
    const [parents,players,tutors,links,offers,bookings] = await Promise.all([db.collection('Parents').get(),db.collection('Players').get(),db.collection('Tutors').get(),db.collection('AccountLinks').get(),db.collection('Match_Offers').where('approval_status','==','PENDING_PARENT_APPROVAL').get(),db.collection('Bookings').get()]);
    res.json({ok:true,data:{
      sessions:[...offers.docs,...bookings.docs].map(d=>{const r=d.data() as Record<string,string>;return {player:r.player_id,tutor:r.tutor_id,status:r.booking_status??r.approval_status,start:r.start_at??r.proposed_start};}),
      parents:parents.docs.map(d=>({id:d.id,name:parentRecordSchema.parse(d.data()).parent_name})),
      players:players.docs.map(d=>{const p=playerRecordSchema.parse(d.data());return {id:d.id,name:p.first_name,parent:p.parent_id,eligible:p.profile_status==='ACTIVE'&&p.consent_status==='GRANTED'};}),
      tutors:tutors.docs.filter(d=>d.id!=='TUT-PREVIEW').map(d=>({id:d.id,name:tutorRecordSchema.parse(d.data()).tutor_display_name})),
      linked:links.docs.map(d=>d.id),provider:env.EMAIL_PROVIDER
    }});
  });
  router.post('/test-mail',async(req,res)=>{
    const user=await auth.getUser(getVerifiedActor(req)?.uid ?? '');
    const message={subject:'Golden Boots | Assessment email test',text:'Test only. No submission required.\n\n'+(env.ASSESSMENT_FORM_URL ?? 'Assessment form link pending setup.')+'\n\nGolden Boots Academy'};
    if(env.EMAIL_PROVIDER==='simulated'){res.json({ok:true,data:{id:message.subject+'\n'+message.text}});return;}
    if(!user.email||!user.emailVerified){res.status(403).json({ok:false,error:{message:'Verify admin email first.'}});return;}
    await db.collection(env.EMAIL_PROVIDER!=='firebase-extension'?'AcademyOutbox':env.FIREBASE_EMAIL_COLLECTION).add({state:'queued',to:[user.email],message});
    res.json({ok:true,data:{id:'Queued for your admin inbox.'}});
  });
  router.post('/',async (req,res)=>{
    const parsed=action.safeParse(req.body);
    const fail=(message:string)=>res.status(400).json({ok:false,error:{code:'ACCOUNT',message}});
    if(!parsed.success){fail('Check the fields, consent and IDs. Use an HTTPS meeting link.');return;}
    const a=parsed.data;
    const by=getVerifiedActor(req)?.uid ?? '';
    const now=new Date().toISOString();
    let uid='';
    let committed=false;
    try {
      const key=a.role==='student'||a.role==='session'?a.player:createStableId(a.role==='parent'?'PAR':'TUT');
      if(a.role!=='session'){
        const user=await auth.createUser({email:a.email,disabled:true,password:randomBytes(32).toString('hex')});
        uid=user.uid;
        await auth.setCustomUserClaims(uid,{app_role:a.role,actor_id:key});
      }
      await db.runTransaction(async tx=>{
        if(a.role==='student'||a.role==='session'){
          const p=playerRecordSchema.parse((await tx.get(db.collection('Players').doc(a.player))).data());
          const family=parentRecordSchema.parse((await tx.get(db.collection('Parents').doc(a.parent))).data());
          if(p.player_id!==key||p.parent_id!==a.parent||family.parent_id!==a.parent||family.account_status!=='ACTIVE'||p.profile_status!=='ACTIVE'||p.consent_status!=='GRANTED') throw Error();
          if(a.role==='session'){
            const t=tutorRecordSchema.parse((await tx.get(db.collection('Tutors').doc(a.tutor))).data());
            if(Date.parse(a.end)-Date.parse(a.start)>10800000||trainingConflict(p.training_slots,a.start,a.end)||a.tutor==='TUT-PREVIEW'||t.tutor_id!==a.tutor||t.active_status!=='ACTIVE'||!t.grades_supported.includes(p.grade)||Date.parse(a.start)<=Date.now()||a.end<=a.start) throw Error();
            for(const collection of ['Bookings','Match_Offers']){
              const rows=await tx.get(db.collection(collection).where(collection==='Bookings'?'booking_status':'approval_status','in',collection==='Bookings'?['CONFIRMED','RESCHEDULED']:['PENDING_PARENT_APPROVAL']));
              if(rows.docs.some(d=>{
                const r=d.data() as Record<string,string>;
                return (r.player_id===key||r.tutor_id===a.tutor)&&(!r.expires_at||Date.parse(r.expires_at)>Date.now())&&Date.parse((r.start_at??r.proposed_start??''))<Date.parse(a.end)&&Date.parse((r.end_at??r.proposed_end??''))>Date.parse(a.start);
              }))throw Error();
            }
            const offer_id=createStableId('OFF');
            tx.create(db.collection('Match_Offers').doc(offer_id),matchOfferRecordSchema.parse({offer_id,player_id:key,tutor_id:a.tutor,subject:t.subjects[0],proposed_start:a.start,proposed_end:a.end,match_score:0,match_reason:'Academy proposal for parent review',approval_status:'PENDING_PARENT_APPROVAL',expires_at:a.start}));
            tx.create(db.collection('AccountAudit').doc(),{by,now,offer_id,key,tutor:a.tutor});
            return;
          }
        } else if(a.role==='parent'){
          const existing=await tx.get(db.collection('Parents').select('parent_email'));
          if(existing.docs.some(d=>String(d.get('parent_email')).toLowerCase()===a.email))throw Error();
          tx.create(db.collection('Parents').doc(key),parentRecordSchema.parse({parent_id:key,parent_name:a.name,parent_email:a.email,account_status:'ACTIVE',consent_timestamp:now,consent_version:'academy-attested-v1'}));
        } else {
          if(a.day){
            if(!/^([01]\d|2[0-2]):[0-5]\d$/.test(a.time))throw Error();
            new Intl.DateTimeFormat('en',{timeZone:a.zone});
            const availability_id=createStableId('AVL');
            tx.create(db.collection('Tutor_Availability').doc(availability_id),{availability_id,tutor_id:key,day_of_week:a.day,start_time:a.time,end_time:String(Number(a.time.slice(0,2))+1).padStart(2,'0')+a.time.slice(2),timezone:a.zone});
          }
          tx.create(db.collection('Tutors').doc(key),tutorRecordSchema.parse({tutor_id:key,tutor_display_name:a.name,tutor_email:a.email,subjects:[a.subject],grades_supported:a.grades,meeting_link:a.link,active_status:'ACTIVE'}));
        }
        tx.create(db.collection('AccountLinks').doc(key),{by,now,uid,role:a.role});
      });
      committed=true;
      if(uid)await auth.updateUser(uid,{disabled:false});
      res.json({ok:true,data:{id:key}});
    }catch(error){
      if(uid&&!committed)await auth.deleteUser(uid).catch(()=>{console.error('Review disabled account',uid);});
      fail(committed?'Record saved. Review disabled account in Firebase.':(error as {code?:string}).code==='auth/email-already-exists'?'Email already registered. Use the existing account.':'Check consent, active IDs, existing links, grade and schedule conflicts.');
    }
  });
  return router;
}
