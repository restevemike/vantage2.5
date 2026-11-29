// Training phase comparisons are descriptive, never medical diagnoses or inferred prescriptions.
const n=v=>v==null||v===""||!Number.isFinite(Number(v))?null:Number(v);
const avg=v=>v.length?v.reduce((a,b)=>a+b,0)/v.length:null;
const dateMs=d=>Date.parse(String(d||"")+"T12:00:00Z");
const weekly=(first,last)=>{const span=(dateMs(last.date)-dateMs(first.date))/86400000;return span>=7?7*(last.weight-first.weight)/span:null;};
const round=(x,d=1)=>x==null?null:Number(x.toFixed(d));
export const goalLabel=g=>({cut:"Cut / recomp",lean:"Lean mass",maintain:"Maintenance"}[g]||"Goal not configured");
export function targetNumber(value) {
  if(value&&typeof value==="object"){const a=n(value.min),b=n(value.max);return a!=null&&b!=null?(a+b)/2:a??b;}
  if(typeof value==="number")return n(value);
  const vals=String(value||"").match(/\d+(?:\.\d+)?/g)?.map(Number)||[];
  return vals.length>=2?(vals[0]+vals[1])/2:vals[0]??null;
}
export function dailyMacroTotals(meals=[],days=[],date) {
  const rows=meals.filter(m=>m.date===date);
  const day=days.find(d=>d.date===date);
  if(!rows.length&&!day)return null;
  return Object.fromEntries(["calories","protein","carbs","fat"].map(key=>[key,
    rows.length ? rows.reduce((sum,row)=>sum+Number(row[key]||0),0) : n(day?.[key])]));
}
export function phaseMacroPosition({meals=[],nutritionDays=[],date,goals={}}){
  const totals=dailyMacroTotals(meals,nutritionDays,date);
  const day=nutritionDays.find(row=>row.date===date);
  return {date,totals,rows:["calories","protein","carbs","fat"].map(key=>{
    const phase=targetNumber(goals?.macros?.[key]), imported=targetNumber(day?.targets?.[key]);
    const target=phase??imported,current=totals?n(totals[key]):null;
    const delta=target!=null&&current!=null?current-target:null;
    return {key,current,target,delta,source:phase!=null?"programme":imported!=null?"daily macro file":"unset",
      status:delta==null?"unknown":Math.abs(delta)<=Math.max(1,target*.05)?"near":delta<0?"under":"over"};
  })};
}
export function phaseMacroWeeks({program,meals=[],nutritionDays=[],sessions=[],date,dayTargetResolver=null}) {
  const start=String(program?.phaseStartedAt||program?.createdAt||date).slice(0,10);
  const goals=program?.phaseGoals||{};
  const dates=[...new Set([...meals,...nutritionDays].map(row=>row.date)
    .filter(d=>d>=start&&d<=date))].sort();
  const groups=new Map();
  for(const d of dates){
    const totals=dailyMacroTotals(meals,nutritionDays,d);
    if(!totals)continue;
    const daySessions=sessions.filter(row=>row.date===d);
    const isTrain=daySessions.some(x=>x.category!=="rest"&&x.sessionType!=="Rest Day");
    const isRest=!isTrain&&daySessions.some(x=>x.category==="rest"||x.sessionType==="Rest Day");
    const override=isTrain?goals.trainingDayTargets:isRest?goals.restDayTargets:null;
    const targetMacros=typeof dayTargetResolver==='function'?
      dayTargetResolver(d):
      { ...(goals.macros||{}), ...Object.fromEntries(Object.entries(override||{}).filter(([,v])=>v!=null)) };
    const weekly=Math.floor((dateMs(d)-dateMs(start))/604800000);
    if(!groups.has(weekly))groups.set(weekly,[]);
    groups.get(weekly).push({date:d,totals,targets:Object.fromEntries(["calories","protein","carbs","fat"].map(k=>
      [k,targetNumber(targetMacros[k])]))});
  }
  return [...groups].sort((a,b)=>a[0]-b[0]).map(([index,days])=>{
    const startDate=new Date(dateMs(start)+index*604800000).toISOString().slice(0,10);
    const keys=["calories","protein","carbs","fat"];
    const actual=Object.fromEntries(keys.map(k=>[k,avg(days.map(day=>day.totals[k]).filter(v=>v!=null))]));
    const targets=Object.fromEntries(keys.map(k=>[k,avg(days.map(day=>day.targets[k]).filter(v=>v!=null))]));
    return {index:index+1,startDate,loggedDays:days.length,actual,targets,
      caloriesDifference:actual.calories!=null&&targets.calories!=null?
        round(actual.calories-targets.calories,0):null};
  });
}

export function sessionPerformance(session) {
  return (session?.exercises||[]).flatMap(e=>{
    const sets=(e.sets||[]).filter(s=>(!s.setType||/^(work|back-off|drop)$/i.test(s.setType))&&n(s.weightKg)>0&&n(s.reps)>0);
    if(!sets.length)return [];
    const id=String(e.sourceExerciseId||e.comparisonStreamId||e.name||"").toLowerCase();
    const e1rm=Math.max(...sets.map(s=>Number(s.weightKg)*(1+Number(s.reps)/30)));
    return [{id,e1rm,volume:sets.reduce((sum,s)=>sum+Number(s.weightKg)*Number(s.reps),0)}];
  });
}
export function phaseSummary({program,sessions=[],vitals=[],bodyMeasurements=[],meals=[],nutritionDays=[],date}) {
  const start=String(program?.phaseStartedAt||program?.createdAt||date).slice(0,10);
  const included=new Set((program?.days||[]).map(d=>d.templateId));
  const completed=sessions.filter(s=>s.completedAt&&s.date>=start&&s.date<=date&&(s.phaseProgramId===program?.id||
    (!s.phaseProgramId&&included.has(s.templateId)))&&(s.exercises||[]).length).sort((a,b)=>a.date.localeCompare(b.date));
  const lifts=new Map();
  for(const session of completed)for(const row of sessionPerformance(session)){
    if(!row.id)continue;
    const values=lifts.get(row.id)||[];values.push({date:session.date,e1rm:row.e1rm});lifts.set(row.id,values);
  }
  const changes=[...lifts.values()].filter(x=>x.length>=2&&x[0].date<x.at(-1).date)
    .map(x=>100*(x.at(-1).e1rm/x[0].e1rm-1)).sort((a,b)=>a-b);
  const median=changes.length?changes[Math.floor(changes.length/2)]:null;
  const dates=new Map();
  for(const v of bodyMeasurements)if(v.date>=start&&v.date<=date&&n(v.weight)!=null)dates.set(v.date,n(v.weight));
  for(const v of vitals)if(v.date>=start&&v.date<=date&&n(v.weight)!=null)dates.set(v.date,n(v.weight));
  const weights=[...dates.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([d,weight])=>({date:d,weight}));
  const first=weights[0],last=weights.at(-1),observed=first&&last?weekly(first,last):null;
  const loggedDates=[...new Set([...meals,...nutritionDays].map(x=>x.date).filter(d=>d>=start&&d<=date))];
  const averages=Object.fromEntries(["calories","protein","carbs","fat"].map(k=>[k,avg(loggedDates
    .map(d=>dailyMacroTotals(meals,nutritionDays,d)?.[k]).filter(v=>v!=null))]));
  const hrRecords=completed.map(row=>row.noopSyncedHr)
    .filter(row=>row?.source==="NOOP self-hosted push"&&n(row.avgHr)!=null&&n(row.peakHr)!=null);
  const avgWorkoutHr=avg(hrRecords.map(row=>n(row.avgHr)));
  const highestWorkoutHr=hrRecords.length?Math.max(...hrRecords.map(row=>Number(row.peakHr))):null;
  const goal=program?.phaseGoals?.goal||null,targetRate=n(program?.phaseGoals?.weeklyKg);
  const comparableWeight=weights.length>=3&&observed!=null,comparableStrength=changes.length>=2;
  let assessment="Evidence still building — more comparable sessions and weigh-ins needed.";
  if(comparableWeight&&comparableStrength) {
    const retained=median>=-3;
    if(goal==="cut")assessment=observed<0&&retained?"Weight decreasing with comparable strength broadly maintained.":"Weight or comparative strength not yet aligned with the cut.";
    if(goal==="lean")assessment=observed>0&&retained?"Weight rising with comparable strength broadly maintained.":"Review weight direction and strength performance.";
    if(goal==="maintain")assessment=Math.abs(observed)<=.25&&retained?"Weight and comparable strength broadly stable.":"Review weight stability and comparable strength.";
  }
  return {start,date,goal,startingWeightKg:n(program?.phaseGoals?.startingWeightKg),phaseSessions:completed.length,weighIns:weights.length,
    firstWeight:first?.weight??null,lastWeight:last?.weight??null,weeklyKg:round(observed,2),
    comparableLifts:changes.length,medianStrengthChangePct:round(median,1),
    noopWorkoutHrSessions:hrRecords.length,avgWorkoutHr:round(avgWorkoutHr,0),highestWorkoutHr,
    loggedMacroDays:loggedDates.length,averages,assessment,
    targetRate:targetRate!=null&&targetRate>0?targetRate:null,
    phaseDays:Math.max(0,Math.floor((dateMs(date)-dateMs(start))/86400000)+1)};
}
