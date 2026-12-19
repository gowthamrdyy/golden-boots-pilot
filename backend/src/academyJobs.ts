import type { GoldenBootsDb } from './db/index.js';
import type { AppEnv } from './config/env.js';
import { runFootballCoach } from './agents/footballCoach.js';
import { runTutorMatchAgent } from './agents/tutorMatchAgent.js';

export function startAcademyJobs(db:GoldenBootsDb,env:AppEnv){
  const scan=async()=>{
    try { await runAcademyJobs(db,env); }
    finally{setTimeout(()=>{void scan();},900000).unref();}
  };
  void scan();
}

export async function runAcademyJobs(db:GoldenBootsDb,env:AppEnv){
    try{
      const today=new Date();
      const day=today.toISOString().slice(0,10);
      today.setUTCDate(today.getUTCDate()-(today.getUTCDay()+6)%7);
      const weekStart=today.toISOString().slice(0,10);
      const players=await db.players.list();
      for(const player of players){
        if(player.profile_status!=='ACTIVE'||player.consent_status!=='GRANTED')continue;
        const playerId=player.player_id;
        try {
          if((await db.parents.getById(player.parent_id))?.account_status!=='ACTIVE')continue;
          const plans=await db.footballPlans.listByPlayerId(playerId);
          if(!plans.some(p=>p.week_start===weekStart)){
            await runFootballCoach(db,env,{playerId,weekStart,eventId:'weekly-'+playerId+'-'+weekStart});
          }
        }catch{console.error('Weekly plan job failed',playerId);}
        try{
          const offers=await db.matchOffers.listByPlayerId(playerId);
          if(offers.some(o=>o.approval_status==='PENDING_PARENT_APPROVAL'&&Date.parse(o.expires_at)>Date.now()))continue;
          const bookings=await db.bookings.listByPlayerId(playerId);
          if(bookings.some(b=>['CONFIRMED','RESCHEDULED'].includes(b.booking_status)&&Date.parse(b.end_at)>Date.now()))continue;
          const eventId='match-'+playerId+'-'+day;
          if((await db.agentLogs.listByPlayerId(playerId)).some(l=>l.status==='SUCCESS'&&l.output_ref.startsWith('evt:'+eventId)))continue;
          if((await db.tutorAvailability.list()).length)await runTutorMatchAgent(db,env,{playerId,eventId});
        }catch{console.error('Tutor suggestion job failed',playerId);}
      }
    }catch{console.error('Academy schedule unavailable');}
}
