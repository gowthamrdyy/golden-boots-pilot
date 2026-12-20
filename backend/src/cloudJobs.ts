import {claimAgents,localRef} from './scheduler.js';
import {academyEmail} from './comms/academyEmail.js';
import {Router} from 'express';
import {randomUUID,timingSafeEqual} from 'node:crypto';
import type {Firestore} from 'firebase-admin/firestore';
import {z} from 'zod';
import type {AppEnv} from './config/env.js';
import type {GoldenBootsDb} from './db/index.js';
import {runAcademyJobs} from './academyJobs.js';
import {queueDueMail} from './reminders.js';

export function cloudJobs(db:GoldenBootsDb,store:Firestore,env:AppEnv){
  const router=Router();
  router.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    const a=Buffer.from(req.get('x-gb-scheduler')??''), b=Buffer.from(env.SCHEDULER_SECRET??'');
    if(b.length<32 || a.length!==b.length || !timingSafeEqual(a,b)){res.sendStatus(403);return;}
    next();
  });
  router.use(async(req,res,next)=>{
    if(['/scan','/claim','/agents'].includes(req.path)&&Number((await localRef(store).get()).get('until'))>Date.now()){
      res.json({ok:true,form:env.ASSESSMENT_FORM_URL,run:false,mail:null});return
    }
    next()
  })
  const out=store.collection('AcademyOutbox');
  router.post('/scan',async(_req,res)=>{
    await queueDueMail(store,'AcademyOutbox');
    res.json({ok:true,form:env.ASSESSMENT_FORM_URL});
  });
  router.post('/agents',async(_req,res)=>{
    const run=await claimAgents(store);
    if(run)await runAcademyJobs(db,env);
    res.json({ok:true,run});
  });
  router.post('/claim',async(req,res)=>{
    const {quota}=z.object({quota:z.number().int().min(0).max(10000)}).parse(req.body);
    const mail=await store.runTransaction(async tx=>{
      const doc=(await tx.get(out.where('state','==','queued').limit(1))).docs[0];
      if(!doc)return null;
      const data=z.object({to:z.array(z.email()).min(1),cc:z.array(z.email()).default([]),message:z.object({subject:z.string(),text:z.string()})}).safeParse(doc.data());
      if(!data.success){tx.update(doc.ref,{state:'review'});return null;}
      if(data.data.to.length+data.data.cc.length>quota)return null;
      const claim=randomUUID();
      tx.update(doc.ref,{state:'sending',claim,started:new Date().toISOString()});
      return {id:doc.id,claim,...data.data,message:academyEmail(data.data.message)};
    });
    res.json({ok:true,mail});
  });
  router.post('/finish',async(req,res)=>{
    const {id,claim,state}=z.object({id:z.string().regex(/^[\w-]+$/),claim:z.uuid(),state:z.enum(['accepted','review'])}).parse(req.body);
    const ref=out.doc(id);
    const ok=await store.runTransaction(async tx=>{
      const doc=await tx.get(ref);
      if(!doc.exists||doc.get('claim')!==claim)return false;
      if(doc.get('state')!=='sending')return doc.get('state')===state;
      tx.update(ref,{state,finished:new Date().toISOString()});return true;
    });
    res.status(ok?200:409).json({ok});
  });
  return router;
}
