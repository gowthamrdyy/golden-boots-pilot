import { useCallback, useEffect, useRef, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { firebaseAuth } from '../lib/firebase';
import { requestJson } from '../lib/apiClient';
import { useLiveRefresh } from '../lib/useLiveRefresh';
import html from './accounts.html?raw';

type Row={id:string;name:string;parent?:string;eligible?:boolean};
type Records={players:Row[];parents:Row[];tutors:Row[];sessions:{player:string;tutor:string;status:string;start:string}[];linked:string[];provider:string};
export function Accounts(){
 const [records,setRecords]=useState<Records>();
 const [notice,setNotice]=useState('');
 const [invite,setInvite]=useState('');
 const latest=useRef<Records|undefined>(undefined);
 const refresh=useCallback(async()=>{
   if(!firebaseAuth)return;
   try{
     const data=await requestJson<Records>('/accounts');
     latest.current=data;
     setRecords(data);
   }catch{setNotice('Could not load account records. Check admin access.');}
 },[]);
 useEffect(()=>{void refresh();},[refresh]);
 useLiveRefresh(refresh);
 if(!firebaseAuth)return null;
 const post=async (data:object)=>requestJson<{id:string}>('/accounts',{method:'POST',body:JSON.stringify(data)});
 return <section className="rounded-xl overflow-hidden bg-surface-container-low">
 <div className="p-5 grid gap-3">
 <h2 className="font-bold text-xl">Academy directory</h2>
 <p>To create a student login, first have the parent add a child. Select Student below, enter a separate email, and fill in both IDs under Connect Parent & Student. Check the link, then choose Create student account.</p>
 {records && <div className="grid gap-3 md:grid-cols-2">{records.players.map(p=><article key={p.id} className="rounded-xl bg-white text-black p-4">
 <strong>{p.name} · {p.id}</strong><p>Parent · {records.parents.find(r=>r.id===p.parent)?.name} ({p.parent})</p>
 <p>{records.linked.includes(p.id)?'Student login linked':'Student login needed'}</p>
 {records.sessions.filter(s=>s.player===p.id).map(s=><p key={s.start+s.tutor}>Tutor · {records.tutors.find(t=>t.id===s.tutor)?.name} ({s.tutor}) · {new Date(s.start).toLocaleString()} · {s.status.replaceAll('_',' ')}</p>)}
 {!records.sessions.some(s=>s.player===p.id)&&<p>No tutor session yet</p>}</article>)}</div>}
 {records && (['parents','players','tutors'] as const).map(k=><details key={k}><summary className="capitalize cursor-pointer">{k} ({records[k].length})</summary>
 {records[k].map(r=><p className="my-2 select-text" key={r.id}>{r.name} · {r.id} {r.parent && ' · '+r.parent} {r.eligible===false?' · Needs consent or activation':records.linked.includes(r.id)?' · Account linked':''}</p>)}</details>)}
 {records&&<button className="underline text-left" onClick={()=>{void requestJson<{id:string}>('/accounts/test-mail',{method:'POST'}).then(r=>{setNotice(r.id);}).catch(()=>{setNotice('Check sender setup and verified admin email.');});}}>{records.provider==='simulated'?'Preview assessment email':'Send test to my admin email'}</button>}
 {invite&&<button className="bg-primary p-3" onClick={()=>{if(firebaseAuth)void sendPasswordResetEmail(firebaseAuth,invite).then(()=>{setNotice('Password setup requested for '+invite);setInvite('');}).catch(()=>{setNotice('Could not request setup. Try Forgot password on the login page.');});}}>Send password setup to {invite}</button>}
 <p role="status" className="whitespace-pre-wrap break-words">{notice}</p>
 </div>
 <iframe title="Academy account and session forms" className="w-full border-0" srcDoc={html} onLoad={e=>{
   const frame=e.currentTarget;
   const doc=frame.contentDocument;
   if(!doc)return;
   const input=(id:string)=>doc.getElementById(id) as HTMLInputElement;
   const value=(id:string)=>input(id).value.trim();
   const say=(id:string,msg:string)=>{input(id+'-status').textContent=msg;};
   let role='tutor';
   doc.querySelectorAll<HTMLButtonElement>('.role-tab').forEach(tab=>{
     tab.onclick=()=>{
       role=tab.dataset.role?.toLowerCase()??'tutor';
       doc.querySelectorAll('.role-tab').forEach(b=>{b.classList.toggle('is-active',b===tab);b.setAttribute('aria-selected',String(b===tab));});
       input('active-role-badge').textContent=tab.textContent;
       input('acc-submit-btn').textContent='Create '+role+' account';
       for(const id of ['acc-name','acc-extra','acc-phone','grade-list']){
         const hide=id==='acc-name'?role==='student':role!=='tutor';
         const field=input(id);
         field.disabled=hide;
         if(field.parentElement)field.parentElement.hidden=hide;
       }
       input('hours').hidden=role!=='tutor';
       input('consent').hidden=role!=='parent';
       say('acc',role==='student'?'Enter both IDs in Connect Parent & Student.':'');
     };
   });
   const observer=new ResizeObserver(()=>{frame.style.height=String(doc.querySelector('main')?.scrollHeight??950)+'px';});
   observer.observe(doc.body);
   frame.contentWindow?.addEventListener('pagehide',()=>{observer.disconnect();});
   doc.querySelectorAll('form').forEach(form=>{
    form.onsubmit=async event=>{
     event.preventDefault();
     const section=form.id==='session-form'?'sess':form.id==='link-form'?'link':'acc';
     const button=form.querySelector('button') as HTMLButtonElement;
     button.disabled=true;
     say(section,'Checking…');
     try{
       const player=value('link-player-id'),parent=value('link-parent-id');
       if(section==='link'){
         const found=latest.current?.players.find(r=>r.id===player&&r.parent===parent&&r.eligible);
         if(!found)throw Error('Check IDs and consent. The parent must first register this player.');
         input('sess-student').value=player;
         input('sess-parent').value=parent;
         say(section,'Verified · '+found.name);
       }else if(section==='sess'){
         const date=new Date(value('sess-date')+'T'+value('sess-time'));
         await post({role:'session',player:value('sess-student'),parent:value('sess-parent'),tutor:value('sess-tutor'),start:date.toISOString(),end:new Date(date.getTime()+Number(value('sess-subject'))*60000).toISOString()});
         say(section,'Waiting for parent approval');
       }else{
         const email=value('acc-email');
         const result=await post({role,email,day:value('weekday'),time:value('slot'),zone:Intl.DateTimeFormat().resolvedOptions().timeZone,player,parent,name:value('acc-name'),subject:value('acc-extra'),link:value('acc-phone'),grades:value('grade-list').split(',').map(Number),consent:input('confirmed').checked?'yes':'no'});
         form.reset();
         setInvite(email);
         say(section,'Created '+result.id+'. Send password setup above.');
         await refresh();
       }
     }catch(err){say(section,err instanceof Error?err.message:'Try again.');}
     finally{button.disabled=false;}
    };
   });
 }}/>
 </section>;
}
