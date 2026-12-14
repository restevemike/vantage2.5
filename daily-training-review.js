import { completedUnique,isResistance,workingEvidence,exerciseReview,progressionCounts,finite } from './training-comparison.js?v=1.6.9';
import { sessionDurationSeconds,isRestSession,isCardioSession } from './metrics-engine.js?v=1.6.1';
import { calculateReadiness } from './readiness.js?v=1.6.1';
import { goalLabel,targetNumber } from './phase-insights.js?v=1.6.8';
import { buildLegacyComparison } from './legacy-review.js?v=1.6.9';
const val=(v,unit='')=>v==null?'Not recorded':String(Math.round(Number(v)*100)/100)+(unit?' '+unit:'');
const dateMs=v=>Date.parse(v||'');
const setText=a=>a.length?a.map(s=>val(finite(s.weightKg),'kg')+' × '+val(finite(s.reps))).join(' · '):'Not recorded';
const dur=s=>{const n=sessionDurationSeconds(s);return n>0?n/60:null;};
const macros=['calories','protein','carbs','fat'];
const macroLabel={calories:'Energy',protein:'Protein',carbs:'Carbohydrates',fat:'Fat'};
const unit=k=>k==='calories'?'kcal':'g';
function vitalsEvidence(session,day){
 if(!session)return {vital:day||null,verified:false,context:'Daily reading; not a pre-session measurement.'};
 const v=session.vitalsSnapshot;
 const timestamp=dateMs(v?.recordedAt||v?.importedAt||v?.createdAt||v?.updatedAt);
 const start=dateMs(session.startedAt);
 if(v&&Number.isFinite(timestamp)&&Number.isFinite(start)&&timestamp<=start&&v.date===session.date)
  return {vital:v,verified:true,context:'Saved pre-session snapshot · '+v.date};
 return {vital:v||day||null,verified:false,context:'Pre-session timing not established; displayed for context only.'};
}
function hr(session){
 if(!session)return {};
 const live=session.noopLiveHr;
 if(live?.summary?.count)return {avg:finite(live.summary.average),peak:finite(live.summary.peak),source:'Live Bluetooth · '+live.summary.count+' samples; coverage '+(live.coverageSeconds??'unknown')+'s'};
 const n=session.noopSyncedHr;
 if(n?.source==='NOOP self-hosted push')return {avg:finite(n.avgHr),peak:finite(n.peakHr),source:'NOOP delayed sync'};
 const h=session.workoutHrSummary;
 if(h&&(h.confirmedAt||h.confirmationStatus==='user-confirmed-screenshot-correction'))return {avg:finite(h.avgHr),peak:finite(h.maxHr??h.peakHr),source:'Confirmed workout summary'};
 if(isCardioSession(session)&&session.cardio?.metrics)return {avg:finite(session.cardio.metrics.avgHr),peak:finite(session.cardio.metrics.maxHr),source:'Saved cardio metrics; check source'};
 return {};
}
export function buildTrainingReview({state,date,sessionId,today,resolveTodayTargets}){
 const history=completedUnique(state.sessions);
 const daySessions=history.filter(s=>s.date===date);
 const draft=state.currentSession?.date===date?state.currentSession:null;
 const session=daySessions.find(s=>s.id===sessionId)||daySessions[0]||null;
 const rest=Boolean(session&&isRestSession(session));
 const strength=Boolean(session&&isResistance(session));
 const cardio=Boolean(session&&isCardioSession(session));
 const recoverySession=Boolean(session&&(session.category==='recovery'||session.recoverySession));
 const status=draft?'Provisional':rest?'Rest day':session?'Complete':'No session recorded';
 const programme=state.programs?.find(p=>p.id===session?.phaseProgramId);
 const imported=state.nutritionDays?.find(d=>d.date===date);
 const todayTargets=date===today&&resolveTodayTargets?resolveTodayTargets():null;
 const goal=session?.phaseGoalSnapshot?.goal||todayTargets?.goal||null;
 const snapshot=session?.phaseGoalSnapshot;
 const snapshotOverride=strength?snapshot?.trainingDayTargets:(rest||cardio||recoverySession)?snapshot?.restDayTargets:null;
 const targets=date===today&&todayTargets?.macros?todayTargets.macros:snapshot?{...snapshot.macros,...Object.fromEntries(Object.entries(snapshotOverride||{}).filter(([,v])=>v!=null))}:imported?.targets||{};
 const phaseSource=date===today&&todayTargets?.macros?'Current programme target; not proof of historical target':snapshot?'Saved session phase snapshot':imported?.targets?'Imported daily targets':'No saved target available';
 const comparisons=exerciseReview(session,history),counts=progressionCounts(comparisons);
 const prev=session?history.find(s=>s.id!==session.id&&dateMs(s.completedAt)<dateMs(session.startedAt||session.completedAt)&&s.templateId&&s.templateId===session.templateId&&String(s.mode||'normal')===String(session.mode||'normal')):null;
 const work=workingEvidence(session),past=workingEvidence(prev);
 const dayVital=state.vitals?.find(v=>v.date===date);
 const evidence=vitalsEvidence(session,dayVital);
 const vital=evidence.vital||{};
 const markers=['hrv','restingHr','sleepHours','recovery','systolic','diastolic'];
 const enough=markers.filter(k=>finite(vital[k])!=null).length>=3;
 const readiness=evidence.verified&&enough?calculateReadiness(vital):null;
 // A reported symptom or explicit recorded red/amber snapshot cannot be overridden by good performance.
 const warning=vital.symptoms||session?.readinessSnapshotAtStart?.level==='red'||session?.decision?.readinessLevel==='red'||readiness?.level==='red';
 const caution=session?.readinessSnapshotAtStart?.level==='amber'||readiness?.level==='amber';
 const alignment=warning?'Recovery priority':caution?'Caution':readiness?.level==='green'&&!readiness.validationWarnings?.length?'Aligned with recorded markers':'Unknown';
 const load=work&&strength?work.workSets+' classified work sets'+(work.unclassified?' · '+work.unclassified+' unclassified':''):'Not applicable';
 const performance=!strength?'Not applicable':!counts.compared?'Unknown':counts.improved&&counts.reduced?'Mixed':counts.mixed?'Mixed':counts.reduced?'Reduced':counts.improved?'Improved':'Stable';
 const verdict=warning?'Recovery priority':!session?'Insufficient data':draft||session.mode==='deload'||session.mode==='bp-watch'||session.mode==='recovery-watch'?'Modified':rest?'Maintenance':strength&&goal==='maintain'&&performance==='Stable'&&alignment!=='Unknown'?'Maintenance':'Insufficient data';
 const next=warning?'Avoid heavy training while the warning remains unresolved. Severe chest pain, fainting or severe unexplained breathlessness: stop and seek urgent medical help (999 for emergency symptoms in the UK).':caution?'Review the recorded caution and recovery before the next hard session.':draft?'Complete and save the session before assessing performance.':counts.improved?'Check the actual prescribed rep range and execution before progressing; do not add sets simply to chase volume.':rest?'Review recovery and follow the next scheduled session.':'Confirm missing context and follow the configured programme rather than inventing a progression target.';
 const day=buildLegacyComparison({...state,mode:'day',end:date}).currentDays[0];
 const h=hr(session),p=hr(prev);
 const metric=(label,a,b,u='')=>[label,val(a,u),val(b,u)];
 const sections=[
  {title:'1. Strength and performance',headers:['Exercise','Previous working sequence','Selected sequence','Assessment'],rows:comparisons.map(e=>[e.name,(e.previousDate?e.previousDate+' · ':'')+setText(e.previous),setText(e.current),e.assessment+(e.phaseChanged?' · phase changed':'')+(e.modeChanged?' · mode changed':'')+(e.confidence?' · '+e.confidence+' identity confidence':'')]),note:strength?'Comparisons use recorded load/reps, compatible identities and conventional work-set sequences; execution and effort may be unverified.':'Not applicable to this session.'},
  {title:'2. Comparative training load',headers:['Metric','Previous '+(prev?.date||''),'Selected'],rows:strength?[metric('Working sets',past?.workSets,work?.workSets),metric('Warm-ups',past?.warmSets,work?.warmSets),metric('Working reps',past?.workReps,work?.workReps),metric('Unclassified sets',past?.unclassified,work?.unclassified),['Recorded failure flags',past?past.recordedFailure+' / '+past.knownFailure:'Not recorded',work?work.recordedFailure+' / '+work.knownFailure:'Not recorded'],metric('Duration',prev?dur(prev):null,dur(session),'min')]:[metric('Duration',prev?dur(prev):null,session?dur(session):null,'min')],note:'Prior load is from a saved session with the same template and mode where available. Matched-volume assessment is omitted when load conventions or comparable sets cannot be established.'},
  {title:'3. Cardiovascular response',headers:['Metric','Previous','Selected'],rows:[metric('Average HR',p.avg,h.avg,'bpm'),metric('Peak HR',p.peak,h.peak,'bpm'),['Source',p.source||'Not recorded',h.source||'Not recorded']],note:'Higher HR is not automatically better. Compare like-for-like conditions; no zones or calories are inferred.'},
  {title:'4. Muscle development, exercise quality and fatigue',headers:['Focus','Finding'],rows:[['Exercises',strength?(session.exercises||[]).map(e=>e.name).join(', '):'Not applicable'],['Notes',session?.notes||session?.cardio?.comments||'Not recorded'],['Exercise notes',strength?(session.exercises||[]).filter(e=>e.notes).map(e=>e.name+': '+e.notes).join(' · ')||'Not recorded':'Not applicable']],note:'No muscle-development or technique conclusion is drawn from load alone.'},
  {title:'5. Recovery alignment',headers:['Marker','Reading','Personal baseline'],rows:[metric('HRV',finite(vital.hrv),finite(vital.hrvBaseline),'ms'),metric('Resting HR',finite(vital.restingHr),finite(vital.rhrBaseline),'bpm'),metric('Sleep',finite(vital.sleepHours),null,'h'),metric('Recovery score',finite(vital.recovery),null,'%'),['Blood pressure',finite(vital.systolic)!=null&&finite(vital.diastolic)!=null?vital.systolic+'/'+vital.diastolic+' mmHg':'Not recorded','Not recorded'],['Symptoms',vital.symptoms?'Reported':'No confirmed symptom report','—']],note:evidence.context+' '+alignment+'. '+(readiness?.reasons||[]).join('. ')},
  {title:'6. Nutrition and recovery',headers:['Metric','Target','Logged','Remaining'],rows:macros.map(k=>{const target=targetNumber(targets[k]),actual=day.values[k];return [macroLabel[k],val(target,unit(k)),val(actual,unit(k)),val(target!=null&&actual!=null?target-actual:null,unit(k))];}).concat([['Hydration',val(finite(vital.dailyHydrationTargetLitres),'L'),val(day.values.dailyHydrationConsumedLitres,'L'),'Not assessed']]),note:phaseSource+'. '+day.nutrition+'. Daily logs may be partial; no automatic nutrition changes.'},
  {title:'7. Next session and progression strategy',headers:['Priority','Action'],rows:[['Next planned session','See active programme; historical next-session snapshot not established'],['Intensity / progression',next]],note:'No automatic weight, set, macro or medication changes.'},
  {title:'8. Final training verdict',headers:['Finding','Assessment'],rows:[['Training status',verdict],['Primary achievement',counts.improved?counts.improved+' comparable exercise exposure(s) improved':rest?'Recorded rest':'No supported progression claim'],['Primary concern',warning?'Recorded recovery warning':alignment==='Unknown'?'Pre-session recovery evidence unavailable':'Review phase-specific adherence'],['Next action',next],['Confidence',counts.compared&&evidence.verified?'Moderate — actual execution and plan adherence may be incomplete':'Low — relevant evidence missing']],note:'Productivity is not inferred from workload alone.'}
 ];
 return {date,sessionId:session?.id||null,sessionName:session?.sessionType||'No session recorded',sessions:daySessions.map(s=>({id:s.id,label:s.sessionType||s.category||'Session'})),status,programme:programme?.name||'Programme not established',goal:goalLabel(goal),verdict,performance,progression:counts.compared?counts.improved+' of '+counts.compared:'Unknown',load,alignment,next,sections};
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const md=x=>String(x??'').replace(/\|/g,'\\|').replace(/\n/g,' ');
export function trainingReviewMarkdown(r){const lines=['# VANTAGE | Daily Training Review','',r.date+' · '+r.sessionName,r.programme+' · '+r.goal,r.status+' · '+r.verdict,'','Performance: '+r.performance+' | Progression: '+r.progression+' | Load: '+r.load+' | Recovery alignment: '+r.alignment,'',r.next];for(const sec of r.sections){lines.push('','## '+sec.title,'','| '+sec.headers.map(md).join(' | ')+' |','| '+sec.headers.map(()=> '---').join(' | ')+' |',...sec.rows.map(row=>'| '+row.map(md).join(' | ')+' |'),'',''+sec.note);}return lines.join('\n')+'\n';}
let chosen={date:'',sessionId:''};
export function selectTrainingReview(date,sessionId=''){chosen={date,sessionId};}
export function renderTrainingReview(state,today,download,resolveTodayTargets){
 const host=document.querySelector('#dailyReviewPanel');if(!host)return;
 if(!chosen.date)chosen.date=today;
 const r=buildTrainingReview({state,date:chosen.date,sessionId:chosen.sessionId,today,resolveTodayTargets});
 chosen.sessionId=r.sessionId||'';
 host.innerHTML='<div class="form-grid"><label>Review date<input type="date" id="reviewDate"></label><label>Saved session<select id="reviewSession">'+(r.sessions.length?r.sessions.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.label)+'</option>').join(''):'<option value="">No saved session</option>')+'</select></label></div><p class="medical-note">'+esc(r.programme+' · '+r.goal+' · '+r.status)+'</p><h3>'+esc(r.verdict)+'</h3><div class="legacy-day-grid">'+[['Performance',r.performance],['Progression',r.progression],['Training load',r.load],['Recovery alignment',r.alignment]].map(([k,v])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong></div>').join('')+'</div><p class="flow-advice">'+esc(r.next)+'</p>'+r.sections.map(sec=>'<details class="legacy-day" open><summary><strong>'+esc(sec.title)+'</strong></summary><div class="legacy-scroll"><table class="legacy-table"><thead><tr>'+sec.headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+sec.rows.map(row=>'<tr>'+row.map((x,i)=>i===0?'<th scope="row">'+esc(x)+'</th>':'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div><p class="medical-note">'+esc(sec.note)+'</p></details>').join('')+'<button type="button" id="reviewExport" class="button button-ghost button-wide">Download Daily Review (.md)</button>';
 const date=host.querySelector('#reviewDate'),session=host.querySelector('#reviewSession');date.value=chosen.date;date.max=today;session.value=chosen.sessionId;
 date.onchange=()=>{if(date.value&&date.value<=today){selectTrainingReview(date.value);renderTrainingReview(state,today,download,resolveTodayTargets);}};
 session.onchange=()=>{chosen.sessionId=session.value;renderTrainingReview(state,today,download,resolveTodayTargets);};
 host.querySelector('#reviewExport').onclick=()=>download(trainingReviewMarkdown(r),'VANTAGE_Training_Review_'+r.date+'.md','text/markdown;charset=utf-8');
}
