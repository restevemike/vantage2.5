// 2026-11-29 user-supplied VANTAGE Macro Goal Baselines & Cycle Logic.
// Starting targets only. Never modifies a meal, a historical workout or saved vitals.
export const MACRO_CYCLE_SOURCE = "VANTAGE | Macro Goal Baselines & Cycle Logic · 2026-11-29";
export const MACRO_CYCLE_PROGRAMME = "Extended Hybrid Heavy Duty — Maintenance to Lean Mass";
export const MACRO_CYCLE_PHASES = Object.freeze([
 {goal:"maintain",name:"Maintenance",startDate:"2026-11-29",endDate:"2026-12-06",durationWeeks:1,startingWeightKg:90.2,weeklyKg:null,
  dailyTargets:{calories:2600,protein:195,carbs:295,fat:70},
  trainingDayTargets:{calories:2800,protein:200,carbs:340,fat:70},
  restDayTargets:{calories:2400,protein:195,carbs:250,fat:70},
  notes:"Maintenance calibration. Stable weekly weight, good recovery and hard-training capacity. Calibrate from reliable weight, waist, activity and food data."},
 {goal:"lean",name:"Lean mass",startDate:"2026-12-07",endDate:"2027-03-21",durationWeeks:15,startingWeightKg:null,weeklyKg:0.12,
  dailyTargets:{calories:2800,protein:195,carbs:330,fat:75},
  trainingDayTargets:{calories:3000,protein:200,carbs:380,fat:75},
  restDayTargets:{calories:2600,protein:195,carbs:285,fat:75},
  notes:"Performance-led lean mass. Gain around 0.12 kg/week and improve comparable lifts without excessive waist gain."},
 {goal:"cut",name:"Cut / recomp",startDate:"2027-03-22",endDate:"2027-07-11",durationWeeks:16,startingWeightKg:null,weeklyKg:0.30,
  dailyTargets:{calories:2250,protein:195,carbs:225,fat:65},
  trainingDayTargets:{calories:2400,protein:200,carbs:265,fat:60},
  restDayTargets:{calories:2100,protein:195,carbs:185,fat:65},
  notes:"Slow cut of approximately 0.30 kg/week. Defend lean mass and comparable lift performance; review repeated >5% regressions before deepening any deficit."}
]);
export const MACRO_CYCLE_SCHEDULE = Object.freeze([
 ["2026-11-29","rest","HDM rest"],
 ["2026-11-30","training","HDM-D · Back/Shoulders/Biceps"],
 ["2026-12-01","rest","LISS"],
 ["2026-12-02","training","HDM-A · Legs/Chest/Triceps"],
 ["2026-12-03","rest","Recovery"],
 ["2026-12-04","training","HDM-B · Back/Shoulders/Biceps"],
 ["2026-12-05","rest","LISS"],
 ["2026-12-06","rest","Rest and review"]
].map(([date,kind,label])=>({date,kind,label})));
export function isCycleProgramme(program) {
  if(!program)return false;
  const name=String(program.name||program.cycle?.name||"").toLowerCase();
  return /extended hybrid heavy duty|maintenance to lean mass|maintenance → lean mass|hdm.extended/.test(name)
    || program.presetId==="hdm-extended";
}
export function plannedPhase(date,plan=MACRO_CYCLE_PHASES) {
  return (plan||[]).find(p=>date>=p.startDate&&date<=p.endDate)||null;
}
export function goalPhase(goal,plan=MACRO_CYCLE_PHASES) {
  return (plan||[]).find(p=>p.goal===goal)||null;
}
export function activeGoalForDate(program,date,plan=MACRO_CYCLE_PHASES) {
  const scheduled=plannedPhase(date,plan);
  const selected=program?.phaseGoals?.goal;
  const manual=program?.macroPhaseMode==="manual" || (!program?.macroPhaseMode && ["maintain","lean","cut"].includes(selected));
  return {goal: manual && ["maintain","lean","cut"].includes(selected) ? selected : (scheduled?.goal||selected||null),
    scheduledGoal:scheduled?.goal||null,mode:manual?"manual":"scheduled"};
}
const isCardio = entry => {
  if(!entry)return false;
  const joined=[entry.category,entry.sessionType,entry.name,entry.label,entry.templateId,entry.sessionId].join(" ").toLowerCase();
  return /\bliss\b|\bcardio\b|\bwalk\b|\brecovery\b|\brest\b|\bbike\b|\bcycling\b/.test(joined);
};
function sessionKind(entry) {
  if(!entry)return null;
  const type=String(entry.category||entry.sessionType||"").toLowerCase();
  if(type==="rest"||type==="cardio"||type==="liss")return "rest";
  if(type==="strength"||type==="resistance"||type==="weightlifting")return "training";
  if(isCardio(entry))return "rest";
  const joined=[entry.name,entry.label,entry.templateId,entry.sessionType,entry.sessionId].join(" ").toLowerCase();
  return /\b(?:hdm[- ]?[abcd]|leg|back|chest|shoulder|strength|resistance|weightlift)\b/.test(joined)?"training":null;
}
export function cycleDayForDate({date,program,sessions=[],draft=null,templates=[],schedule=MACRO_CYCLE_SCHEDULE}) {
  // Actual/explicit same-date plans take precedence over a calendar template.
  const entries=[...(draft?.date===date?[draft]:[]),...sessions.filter(s=>s?.date===date)];
  const classifications=entries.map(entry=>{
    const template=templates.find(row=>row.id===entry.templateId);
    return {kind:sessionKind({...template,...entry}),
      label:entry.name||entry.label||entry.sessionType||template?.name||""};
  });
  if(classifications.some(row=>row.kind==="training"))return {kind:"training",source:"same-date workout",label:classifications.find(row=>row.kind==="training")?.label||""};
  if(classifications.some(row=>row.kind==="rest"))return {kind:"rest",source:"same-date rest/LISS",label:classifications.find(row=>row.kind==="rest")?.label||""};
  if(isCycleProgramme(program)) {
    const scheduled=schedule.find(row=>row.date===date);
    if(scheduled)return {kind:scheduled.kind,source:"HDM planned schedule",label:scheduled.label};
  }
  return {kind:null,source:"unclassified",label:""};
}
export function resolveMacroCycle({program,date,sessions=[],draft=null,templates=[],steps=null}) {
  const enabled=isCycleProgramme(program)||Array.isArray(program?.macroCyclePlan);
  const plan=Array.isArray(program?.macroCyclePlan)&&program.macroCyclePlan.length?program.macroCyclePlan:MACRO_CYCLE_PHASES;
  const goalInfo=activeGoalForDate(program,date,plan);
  const phase=enabled?goalPhase(goalInfo.goal,plan):null;
  const day=cycleDayForDate({date,program,sessions,draft,templates});
  const targetType=day.kind==="training"?"trainingDayTargets":day.kind==="rest"?"restDayTargets":"dailyTargets";
  const targets=phase?.[targetType]||null;
  const demanding=/\bleg\b|\bback\b|\bhdm[- ]?[abcd]\b/i.test(day.label||"");
  const highActivity=day.kind==="rest"&&Number(steps)>=15000&&steps!=null;
  const suggestions=[];
  if(demanding&&day.kind==="training")suggestions.push("Prioritise carbohydrate around demanding lifting, especially legs or back.");
  if(highActivity)suggestions.push("High activity on a nominal rest day: consider +25–50 g carbs, especially before a demanding lift tomorrow. Do not match wearable calories one-for-one.");
  if(!day.kind)suggestions.push("No planned or logged workout type for this date; using the neutral daily target, not assuming a rest day.");
  return {enabled,phase,plan,goalInfo,day,targetType,targets,highActivity,suggestions};
}

export function cycleAdjustmentReview({goal,phaseDays=0,loggedMacroDays=0,weighIns=0,weeklyKg=null,
  comparableLifts=0,medianStrengthChangePct=null}={}) {
  // A recommendation to review is not a target mutation. Missing logs do not count as zero.
  if(phaseDays<14||loggedMacroDays<7||weighIns<3||weeklyKg==null)
    return {status:"building",message:"Evidence still building. Prefer at least 7 logged intake/weight days and 10–14 days of trend before changing this starting baseline."};
  if(goal==="maintain"){
    return {status:"review",message:"Maintenance: check the 10–14 day weight/waist and performance trends. If weight drifts materially with reliable intake, review roughly 100–150 kcal/day, generally via carbohydrates."};
  }
  if(goal==="lean"){
    if(weeklyKg<=0&&comparableLifts>=2&&medianStrengthChangePct!=null&&medianStrengthChangePct<=0)
      return {status:"review",message:"Lean-mass review: weight is flat/down and comparable strength has not improved. Check recovery and adherence; consider roughly +100–150 kcal/day, primarily carbohydrate, if the trend persists."};
    return {status:"observe",message:"Lean-mass phase: target about +0.12 kg/week and improving comparable lifts. Avoid reacting to a few days of scale change."};
  }
  if(goal==="cut"){
    if(weeklyKg>=0)
      return {status:"review",message:"Cut/recomp review: weight is not trending down despite available logging. Check adherence and waist trend; consider about 100–150 kcal/day less or modest extra activity only after review."};
    if(comparableLifts>=2&&medianStrengthChangePct!=null&&medianStrengthChangePct<-5)
      return {status:"review",message:"Cut/recomp: matched lifts show possible deterioration. Confirm repeated comparable exposures and investigate sleep, recovery, carbohydrates, setup, pain and fatigue before deepening the deficit."};
    return {status:"observe",message:"Cut/recomp: target roughly 0.30 kg/week loss while defending comparable strength and lean tissue. Avoid an unnecessarily aggressive deficit."};
  }
  return {status:"neutral",message:"No active goal is selected; use the linked cycle plan to establish a starting baseline."};
}
