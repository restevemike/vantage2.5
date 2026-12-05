// Conservative comparable-work-set evidence shared by Daily Review and Legacy.
import { exerciseCompatibility } from './workout-history.js?v=1.4.3';
export const finite=v=>v==null||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))?null:Number(v);
export const isCompleted=s=>Boolean(s?.id&&s.completedAt&&Number.isFinite(Date.parse(s.completedAt))&&s.status!=='draft'&&s.status!=='incomplete');
export const isResistance=s=>Array.isArray(s?.exercises)&&s.exercises.length>0&&!['recovery','rest'].includes(s.category)&&!s.recoverySession;
export function completedUnique(sessions=[]){
 const map=new Map();
 for(const s of sessions.filter(isCompleted)){const old=map.get(s.id);if(!old||String(s.updatedAt||s.completedAt)>String(old.updatedAt||old.completedAt))map.set(s.id,s);}
 return [...map.values()].sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt));
}
const kind=s=>String(s?.setType||'').toLowerCase();
const valid=s=>finite(s?.reps)>0&&s?.completed!==false;
const conventional=s=>kind(s)==='work'&&valid(s)&&finite(s.weightKg)>0&&!(finite(s.holdSeconds)>0)&&!s.assistedReps&&!s.forcedReps&&!/assisted|forced|rest.pause|drop set/i.test(String(s.notes||''));
export function workingEvidence(session){
 if(!isCompleted(session))return null;
 const sets=(session.exercises||[]).flatMap(e=>e.sets||[]).filter(valid);
 const work=sets.filter(s=>/^(work|working|back-off|drop|rest-pause)$/.test(kind(s)));
 const warm=sets.filter(s=>kind(s).includes('warm'));
 const unknown=sets.filter(s=>!kind(s)||(!kind(s).includes('warm')&&!/^(work|working|back-off|drop|rest-pause|skipped)$/.test(kind(s))));
 return {workSets:work.length,warmSets:warm.length,workReps:work.reduce((n,s)=>n+Number(s.reps),0),unclassified:unknown.length,
  recordedFailure:work.filter(s=>s.failure===true).length,knownFailure:work.filter(s=>typeof s.failure==='boolean').length};
}
export function compareWorkSequences(previous,current){
 const a=(previous?.sets||[]).filter(s=>kind(s)==='work'&&valid(s)),b=(current?.sets||[]).filter(s=>kind(s)==='work'&&valid(s));
 if(!a.length||a.length!==b.length||!a.every(conventional)||!b.every(conventional))return {assessment:'Not comparable',previous:a,current:b};
 // Do not compare across a changed documented hold or materially different rest interval.
 if(a.some((s,i)=>s.restRecorded===true&&b[i].restRecorded===true&&finite(s.restSeconds)!=null&&finite(b[i].restSeconds)!=null&&Math.abs(Number(s.restSeconds)-Number(b[i].restSeconds))>30))return {assessment:'Not comparable',previous:a,current:b};
 const outcomes=a.map((s,i)=>{const l=Number(b[i].weightKg)-Number(s.weightKg),r=Number(b[i].reps)-Number(s.reps);
  if(l===0&&r===0)return 'Stable';if(l>=0&&r>=0)return 'Improved';if(l<=0&&r<=0)return 'Reduced';return 'Mixed';});
 const improved=outcomes.includes('Improved'),reduced=outcomes.includes('Reduced');
 const assessment=outcomes.includes('Mixed')||(improved&&reduced)?'Mixed':improved?'Improved':reduced?'Reduced':'Stable';
 return {assessment,previous:a,current:b};
}
export function exerciseReview(session,sessions){
 if(!isCompleted(session)||!isResistance(session))return [];
 const start=Date.parse(session.startedAt||session.completedAt);
 const earlier=completedUnique(sessions).filter(s=>s.id!==session.id&&Date.parse(s.completedAt)<start&&isResistance(s));
 return (session.exercises||[]).map(e=>{
  let found=null;
  for(const s of earlier){
   const matches=(s.exercises||[]).map(old=>({old,identity:exerciseCompatibility(old,e)})).filter(x=>x.identity.compatible);
   if(matches.length===1){found={session:s,...matches[0]};break;}
  }
  if(!found)return {name:e.name||'Exercise',assessment:'New / no comparable history',previousDate:null,current:(e.sets||[]).filter(s=>kind(s)==='work'&&valid(s)),previous:[]};
  const sameMode=String(session.mode||'normal')===String(found.session.mode||'normal');
  const compare=compareWorkSequences(found.old,e);
  const phaseChanged=Boolean(session.phaseGoalSnapshot?.goal&&found.session.phaseGoalSnapshot?.goal&&session.phaseGoalSnapshot.goal!==found.session.phaseGoalSnapshot.goal);
  return {name:e.name||'Exercise',...compare,assessment:sameMode?compare.assessment:'Not comparable',previousDate:found.session.date,confidence:found.identity.level,phaseChanged,modeChanged:!sameMode};
 });
}
export function progressionCounts(rows){const comparable=rows.filter(x=>['Improved','Stable','Reduced','Mixed'].includes(x.assessment));return {compared:comparable.length,improved:comparable.filter(x=>x.assessment==='Improved').length,stable:comparable.filter(x=>x.assessment==='Stable').length,reduced:comparable.filter(x=>x.assessment==='Reduced').length,mixed:comparable.filter(x=>x.assessment==='Mixed').length};}
