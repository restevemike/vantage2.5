// Read-only, date-aligned cross-domain history for VANTAGE.
import { isRestSession, isCardioSession, sessionDurationSeconds } from './metrics-engine.js?v=1.6.1';
import { exerciseReview, progressionCounts, completedUnique } from './training-comparison.js?v=1.6.9';
import { targetNumber } from './phase-insights.js?v=1.6.8';
const DAY=86400000;
const fields=['calories','protein','carbs','fat'];
const vitalFields=['hrv','restingHr','systolic','diastolic','pulse','sleepHours','recovery','weight','respiratoryRate','dailyHydrationConsumedLitres'];
const number=v=>v==null||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))?null:Number(v);
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
const iso=t=>new Date(t).toISOString().slice(0,10);
const stamp=d=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(d||''))throw Error('Choose a valid date.');const t=Date.parse(d+'T00:00:00Z');if(!Number.isFinite(t)||iso(t)!==d)throw Error('Choose a valid date.');return t;};
export function legacyWindows({mode='week',end,start}){
  const e=stamp(end),s=mode==='period'?stamp(start):e-(({day:1,week:7,month:30})[mode]||7)*DAY+DAY;
  const length=(e-s)/DAY+1;
  if(length<1||length>3660)throw Error('Select a period of 1–3,660 days.');
  return {current:{start:iso(s),end:iso(e)},previous:{start:iso(s-length*DAY),end:iso(s-DAY)},length};
}
function latestByDate(records=[]){
  const map=new Map();
  for(const record of records){if(!record?.date)continue;const old=map.get(record.date);
    if(!old||String(record.updatedAt||record.createdAt||'')>String(old.updatedAt||old.createdAt||''))map.set(record.date,record);}
  return map;
}
function unique(records=[]){
  const map=new Map();
  for(const record of records){if(!record?.id)continue;const old=map.get(record.id);
    if(!old||String(record.updatedAt||record.completedAt||'')>String(old.updatedAt||old.completedAt||''))map.set(record.id,record);}
  return [...map.values()];
}
function groupDate(records){const out=new Map();for(const r of records){if(!r.date)continue;if(!out.has(r.date))out.set(r.date,[]);out.get(r.date).push(r);}return out;}
function dailyMacro(meals,summary){
  // Same source precedence as existing Meals view. Never add an imported total to its individual meals.
  if(!meals.length&&!summary)return null;
  return Object.fromEntries(fields.map(k=>[k,meals.length?(meals.every(m=>number(m[k])!=null)?meals.reduce((s,m)=>s+number(m[k]),0):null):number(summary?.[k])]));
}
function workSet(s){return /^(work|working|back-off|drop|rest-pause)$/i.test(String(s.setType||''))&&number(s.reps)>0&&s.completed!==false;}
function dayRecord(date,sessions,vital,meals,summary,history){
  const completed=sessions.filter(s=>s.completedAt&&s.status!=='draft'&&s.status!=='incomplete');
  const strength=completed.filter(s=>!isRestSession(s)&&s.category!=='recovery'&&!s.recoverySession&&Array.isArray(s.exercises)&&s.exercises.length>0),cardio=completed.filter(isCardioSession);
  const hasSession=completed.length>0;
  const sets=strength.flatMap(s=>(s.exercises||[]).flatMap(e=>e.sets||[]));
  const hasUnknownSets=sets.some(s=>number(s.reps)>0&&!s.setType);
  const training=[...new Set([...strength,...cardio])];
  const durations=training.map(sessionDurationSeconds).filter(x=>x>0);
  const cardioDurations=cardio.map(sessionDurationSeconds).filter(x=>x>0);
  const macro=dailyMacro(meals,summary);
  const progression=progressionCounts(strength.flatMap(s=>exerciseReview(s,history)));
  const recordedTargets=Object.fromEntries(fields.map(k=>[k,targetNumber(summary?.targets?.[k])]));
  const hrs=training.map(s=>s.noopSyncedHr).filter(h=>h?.source==='NOOP self-hosted push');
  const hr=mean(hrs.map(h=>number(h.avgHr)).filter(v=>v!=null));
  const values={strengthSessions:hasSession?strength.length:null,cardioSessions:hasSession?cardio.length:null,
    workingSets:hasSession&&!hasUnknownSets?sets.filter(workSet).length:null,
    comparedExercises:progression.compared||null,improvedExercises:progression.compared?progression.improved:null,reducedExercises:progression.compared?progression.reduced:null,
    trainingMinutes:durations.length?durations.reduce((a,b)=>a+b,0)/60:hasSession&&!strength.length&&!cardio.length?0:null,
    cardioMinutes:cardioDurations.length?cardioDurations.reduce((a,b)=>a+b,0)/60:hasSession&&!cardio.length?0:null,workoutHr:hr,
    ...Object.fromEntries(fields.map(k=>[k,macro?.[k]??null])),
    ...Object.fromEntries(vitalFields.map(k=>[k,number(vital?.[k])])),
    ...Object.fromEntries(fields.map(k=>[k+'Difference',macro?.[k]!=null&&recordedTargets[k]!=null?macro[k]-recordedTargets[k]:null]))};
  return {date,values,training:strength.length||cardio.length?'Completed session':completed.some(isRestSession)?'Recorded rest':completed.some(s=>s.recoverySession||s.category==='recovery')?'Recorded recovery':'No session recorded',
    nutrition:meals.length?'Individual meals — completeness unconfirmed':summary?'Imported daily total':'Not logged',vitals:vital?'Recorded vitals':'Not logged'};
}
export const legacyMetrics=[
 ['Training','Strength sessions','strengthSessions','',0,'sum'],['Training','Cardio sessions','cardioSessions','',0,'sum'],['Training','Comparable exercise exposures','comparedExercises','',0,'sum'],['Training','Improved exercise exposures','improvedExercises','',0,'sum'],['Training','Reduced exercise exposures','reducedExercises','',0,'sum'],['Training','Classified working sets','workingSets','',0,'sum'],['Training','Recorded training time','trainingMinutes','min',0,'sum'],['Training','Recorded cardio time','cardioMinutes','min',0,'sum'],['Training','Mean daily NOOP workout HR','workoutHr','bpm',0,'mean'],
 ['Nutrition','Energy intake','calories','kcal',0,'mean'],['Nutrition','Protein','protein','g',1,'mean'],['Nutrition','Carbohydrate','carbs','g',1,'mean'],['Nutrition','Fat','fat','g',1,'mean'],
 ['Nutrition','Energy vs recorded daily target','caloriesDifference','kcal',0,'mean'],['Nutrition','Protein vs recorded daily target','proteinDifference','g',1,'mean'],['Nutrition','Carbs vs recorded daily target','carbsDifference','g',1,'mean'],['Nutrition','Fat vs recorded daily target','fatDifference','g',1,'mean'],
 ['Vitals','HRV','hrv','ms',1,'mean'],['Vitals','Resting HR','restingHr','bpm',1,'mean'],['Vitals','Systolic BP','systolic','mmHg',1,'mean'],['Vitals','Diastolic BP','diastolic','mmHg',1,'mean'],['Vitals','Cuff pulse','pulse','bpm',1,'mean'],['Vitals','Sleep','sleepHours','h',2,'mean'],['Vitals','Recorded recovery score','recovery','%',1,'mean'],['Vitals','Weight','weight','kg',2,'mean'],['Vitals','Respiratory rate','respiratoryRate','/min',1,'mean'],['Vitals','Hydration','dailyHydrationConsumedLitres','L',2,'mean']
];
export function buildLegacyComparison({sessions=[],vitals=[],meals=[],nutritionDays=[],mode='week',start,end}){
  const windows=legacyWindows({mode,start,end});
  const history=completedUnique(sessions),sm=groupDate(history),mm=groupDate(unique(meals)),vm=latestByDate(vitals),nm=latestByDate(nutritionDays);
  const make=w=>Array.from({length:windows.length},(_,i)=>{const date=iso(stamp(w.start)+i*DAY);return dayRecord(date,sm.get(date)||[],vm.get(date),mm.get(date)||[],nm.get(date),history);});
  const current=make(windows.current),previous=make(windows.previous);
  const stats=(rows,key,method)=>{const values=rows.map(r=>r.values[key]).filter(v=>v!=null);return {count:values.length,value:values.length?(method==='sum'?values.reduce((a,b)=>a+b,0):mean(values)):null};};
  const metrics=legacyMetrics.map(([group,label,key,unit,digits,method])=>{const c=stats(current,key,method),p=stats(previous,key,method);return {group,label,key,unit,digits,method,current:c,previous:p,change:c.value!=null&&p.value!=null?c.value-p.value:null};});
  return {...windows,currentDays:current,previousDays:previous,metrics};
}
const enc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const display=(v,d=0)=>v==null?'—':Number(v).toLocaleString('en-GB',{maximumFractionDigits:d});
function rowText(m,side){const s=m[side];return s.value==null?'—':display(s.value,m.digits)+(m.unit?' '+m.unit:'');}
export function legacyMarkdown(result){
  const lines=['# VANTAGE | Legacy','',result.current.start+' to '+result.current.end+' versus '+result.previous.start+' to '+result.previous.end,'','| Metric | Previous | Selected | Change | Recorded days (previous / selected) |','|---|---:|---:|---:|---:|'];
  for(const m of result.metrics)lines.push('| '+m.label+' | '+rowText(m,'previous')+' | '+rowText(m,'current')+' | '+(m.change>0?'+':'')+display(m.change,m.digits)+' | '+m.previous.count+' / '+m.current.count+' |');
  lines.push('','Training totals use recorded completed sessions only. Nutrition and vital averages use logged days only; nutrition completeness is not established. Historic targets are used only when saved in imported daily data. Differences are descriptive, not causal. Missing values are not zero.');return lines.join('\n')+'\n';
}
let settings={mode:'week',start:'',end:''};
export function renderLegacy(state,today,download){
  const host=document.querySelector('#legacyPanel');
  if(!host)return;
  if(!settings.end)settings.end=today;
  if(!settings.start)settings.start=iso(stamp(settings.end)-6*DAY);
  host.innerHTML='<div class="panel-heading"><div><p class="eyebrow">VANTAGE · Legacy</p><h3>Training, nutrition &amp; vitals over time</h3></div></div><div class="form-grid"><label>Comparison period<select id="legacyMode"><option value="day">Day by day</option><option value="week">Week · 7 days</option><option value="month">Month · 30 days</option><option value="period">Custom period</option></select></label><label>End date<input id="legacyEnd" type="date"></label><label id="legacyStartLabel">Start date<input id="legacyStart" type="date"></label></div><div id="legacyResult" aria-live="polite"></div>';
  const get=id=>host.querySelector('#'+id);
  get('legacyMode').value=settings.mode;get('legacyEnd').value=settings.end;get('legacyEnd').max=today;get('legacyStart').value=settings.start;get('legacyStart').max=today;
  function draw(){
    get('legacyStartLabel').hidden=settings.mode!=='period';
    const target=get('legacyResult');
    try{
      if(settings.end>today)throw Error('End date cannot be in the future.');
      const r=buildLegacyComparison({...state,...settings});
      const groups=['Training','Nutrition','Vitals'].map(g=>'<h4>'+g+'</h4><div class="legacy-scroll"><table class="legacy-table"><thead><tr><th>Metric</th><th>Previous</th><th>Selected</th><th>Change</th></tr></thead><tbody>'+r.metrics.filter(m=>m.group===g).map(m=>'<tr><th scope="row">'+enc(m.label)+(m.method==='mean'?' <small>(avg)</small>':'')+'</th><td>'+enc(rowText(m,'previous'))+'<small>'+m.previous.count+'/'+r.length+' days</small></td><td>'+enc(rowText(m,'current'))+'<small>'+m.current.count+'/'+r.length+' days</small></td><td>'+enc((m.change>0?'+':'')+display(m.change,m.digits))+'</td></tr>').join('')+'</tbody></table></div>').join('');
      const daily=r.currentDays.slice().reverse().map(d=>'<details class="legacy-day"><summary>'+enc(d.date)+' · '+enc(d.training)+'</summary><p class="medical-note">'+enc(d.nutrition)+' · '+enc(d.vitals)+'</p><div class="legacy-day-grid">'+r.metrics.filter(m=>d.values[m.key]!=null).map(m=>'<div><small>'+enc(m.label)+'</small><strong>'+enc(display(d.values[m.key],m.digits)+' '+m.unit)+'</strong></div>').join('')+'</div></details>').join('');
      target.innerHTML='<p class="medical-note">Selected: '+r.current.start+' to '+r.current.end+'<br>Previous: '+r.previous.start+' to '+r.previous.end+'. Equal-length periods.</p>'+groups+'<p class="medical-note">Averages use recorded days, not zero-filled dates. Training totals cover recorded completed sessions only. Nutrition logs may be partial. Target differences use saved daily targets only; historical targets not saved remain unknown. Vitals are recorded observations, not proof of cause or diagnosis.</p><details class="legacy-breakdown"><summary>Daily breakdown · '+r.length+' days</summary>'+daily+'</details><button id="legacyExport" class="button button-ghost button-wide" type="button">Download Legacy comparison (.md)</button>';
      get('legacyExport').onclick=()=>download(legacyMarkdown(r),'VANTAGE_Legacy_'+r.current.end+'.md','text/markdown;charset=utf-8');
    }catch(e){target.textContent=e.message||'Unable to compare the dates.';}
  }
  for(const [id,key] of [['legacyMode','mode'],['legacyStart','start'],['legacyEnd','end']])get(id).onchange=e=>{settings[key]=e.target.value;draw();};
  draw();
}
