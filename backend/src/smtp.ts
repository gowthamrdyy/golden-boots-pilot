import {academyEmail} from './comms/academyEmail.js';
import nodemailer from 'nodemailer';
import type { Firestore } from 'firebase-admin/firestore';
import { z } from 'zod';

const mail = z.object({to:z.array(z.email()).min(1),cc:z.array(z.email()).optional(),message:z.object({subject:z.string(),text:z.string()})});
export function startSmtp(db:Firestore,enabled:()=>boolean=()=>true){
  const {SMTP_HOST:host,SMTP_PORT,SMTP_USER:user,SMTP_PASS:pass,SMTP_FROM}=process.env;
  const port=Number(SMTP_PORT||587);
  const from=z.email().parse(SMTP_FROM);
  if(!host||!user||!pass)throw Error('Configure SMTP_HOST, SMTP_USER and SMTP_PASS');
  const client=nodemailer.createTransport({host,port,secure:port===465,requireTLS:true,auth:{user,pass}});
  const run=async()=>{
    try{
      if(!enabled())return;
      const pending=await db.collection('AcademyOutbox').where('state','==','queued').limit(25).get();
      for(const doc of pending.docs){
        if(!enabled())break;
        const claimed=await db.runTransaction(async tx=>{
          const row=await tx.get(doc.ref);
          if(row.get('state')!=='queued')return false;
          tx.update(doc.ref,{state:'sending',started:new Date().toISOString()});
          return true;
        });
        if(!claimed)continue;
        try{
          const m=mail.parse((await doc.ref.get()).data());
          const result=await client.sendMail({from,to:m.to,cc:m.cc,subject:m.message.subject,text:m.message.text,html:academyEmail(m.message).html});
          await doc.ref.update({state:result.rejected.length?'partial':'accepted',finished:new Date().toISOString()});
        }catch{await doc.ref.update({state:'review'});}
      }
    }catch{console.error('Mail queue unavailable');}
    finally{setTimeout(()=>{void run();},30000).unref();}
  };
  void run();
}
