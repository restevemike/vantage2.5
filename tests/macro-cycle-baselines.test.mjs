import test from 'node:test';
import assert from 'node:assert/strict';
import {MACRO_CYCLE_PHASES,isCycleProgramme,plannedPhase,goalPhase,activeGoalForDate,cycleDayForDate,resolveMacroCycle,cycleAdjustmentReview} from '../macro-cycle-plan.js';
import {parsePhaseBaselinePlanMarkdown} from '../phase-baseline.js';
import {phaseMacroPosition,phaseMacroWeeks} from '../phase-insights.js';
const programme={id:'hdm-ext',name:'Extended Hybrid Heavy Duty · Maintenance → Lean Mass',days:[]};
const target=(date,extras={})=>resolveMacroCycle({program:programme,date,...extras});
test('uploaded three-phase targets are represented exactly in the built-in plan',()=>{
 assert.equal(MACRO_CYCLE_PHASES.length,3);
 const [m,l,c]=MACRO_CYCLE_PHASES;
 assert.deepEqual([m.goal,m.startDate,m.endDate,m.startingWeightKg],['maintain','2026-11-29','2026-12-06',90.2]);
 assert.deepEqual(m.dailyTargets,{calories:2600,protein:195,carbs:295,fat:70});
 assert.deepEqual(m.trainingDayTargets,{calories:2800,protein:200,carbs:340,fat:70});
 assert.deepEqual(m.restDayTargets,{calories:2400,protein:195,carbs:250,fat:70});
 assert.deepEqual([l.goal,l.startDate,l.endDate,l.weeklyKg],['lean','2026-12-07','2027-03-21',0.12]);
 assert.deepEqual(l.dailyTargets,{calories:2800,protein:195,carbs:330,fat:75});
 assert.deepEqual(l.trainingDayTargets,{calories:3000,protein:200,carbs:380,fat:75});
 assert.deepEqual(l.restDayTargets,{calories:2600,protein:195,carbs:285,fat:75});
 assert.deepEqual([c.goal,c.startDate,c.endDate,c.weeklyKg],['cut','2027-03-22','2027-07-11',0.30]);
 assert.deepEqual(c.dailyTargets,{calories:2250,protein:195,carbs:225,fat:65});
 assert.deepEqual(c.trainingDayTargets,{calories:2400,protein:200,carbs:265,fat:60});
 assert.deepEqual(c.restDayTargets,{calories:2100,protein:195,carbs:185,fat:65});
});
test('calendar transitions are correct on phase boundaries',()=>{
 assert.equal(plannedPhase('2026-11-29').goal,'maintain');
 assert.equal(plannedPhase('2026-12-06').goal,'maintain');
 assert.equal(plannedPhase('2026-12-07').goal,'lean');
 assert.equal(plannedPhase('2027-03-21').goal,'lean');
 assert.equal(plannedPhase('2027-03-22').goal,'cut');
 assert.equal(plannedPhase('2027-07-11').goal,'cut');
 assert.equal(plannedPhase('2027-07-12'),null);
});
test('scheduled HDM day selects rest or resistance targets, not simply all sessions=training',()=>{
 assert.ok(isCycleProgramme(programme));
 assert.equal(target('2026-11-29').targets.calories,2400);
 assert.equal(target('2026-11-30').targets.calories,2800);
 assert.equal(target('2026-12-01').targets.calories,2400);
 assert.equal(target('2026-12-02').targets.carbs,340);
 assert.equal(target('2026-12-03').targets.calories,2400);
});
test('outside the known workout calendar with no same-date session uses neutral target',()=>{
 const result=target('2026-12-07');
 assert.equal(result.goalInfo.goal,'lean');
 assert.equal(result.day.kind,null);
 assert.deepEqual(result.targets,goalPhase('lean').dailyTargets);
});
test('explicit LISS and resistance workouts classify safely and resistance wins',()=>{
 const date='2026-12-10';
 assert.equal(target(date,{sessions:[{date,category:'cardio',name:'Easy LISS'}]}).targets.calories,2600);
 assert.equal(target(date,{sessions:[{date,category:'strength',name:'Legs'}]}).targets.calories,3000);
 assert.equal(target(date,{sessions:[{date,category:'rest'},{date,category:'strength'}]}).day.kind,'training');
 assert.equal(cycleDayForDate({date,program:programme,sessions:[{date,sessionType:'LISS'}]}).kind,'rest');
});
test('user-selected goal stays authoritative unless programme explicitly follows calendar',()=>{
 const manual={...programme,phaseGoals:{goal:'cut'}};
 assert.equal(resolveMacroCycle({program:manual,date:'2026-11-29'}).targets.calories,2100);
 assert.equal(activeGoalForDate(manual,'2026-11-29').mode,'manual');
 const scheduled={...manual,macroPhaseMode:'scheduled'};
 assert.equal(resolveMacroCycle({program:scheduled,date:'2026-11-29'}).targets.calories,2400);
});
test('high steps lead to a suggestion rather than silently changing targets',()=>{
 const normal=target('2026-11-29',{steps:15100});
 assert.deepEqual(normal.targets,goalPhase('maintain').restDayTargets);
 assert.ok(normal.suggestions.some(x=>x.includes('+25–50 g')));
});
test('missing meal logs remain missing, not zero intake',()=>{
 const result=phaseMacroPosition({meals:[],nutritionDays:[],date:'2026-11-29',
  goals:{macros:target('2026-11-29').targets}});
 assert.ok(result.rows.every(row=>row.current===null&&row.target!=null&&row.status==='unknown'));
});
test('weekly averages can resolve daily plan targets without overwriting meal records',()=>{
 const date='2026-12-08';
 const meals=[{date,calories:2700,protein:195,carbs:290,fat:75}];
 const weekly=phaseMacroWeeks({program:{...programme,phaseStartedAt:'2026-12-07'},
   meals,nutritionDays:[],sessions:[],date,dayTargetResolver:day=>target(day).targets});
 assert.equal(weekly.length,1);
 assert.equal(weekly[0].targets.calories,2800);
 assert.equal(weekly[0].actual.calories,2700);
});
test('three baseline fences can be imported as a roadmap without touching a programme',()=>{
 const blocks=MACRO_CYCLE_PHASES.map(p=>'\`\`\`vantage-phase-baseline\n'+JSON.stringify({
   schema:'vantage-phase-baseline-v1',programmeName:'Extended Hybrid Heavy Duty — Maintenance to Lean Mass',
   goal:p.goal,phaseStartDate:p.startDate,durationWeeks:p.durationWeeks,
   startingWeightKg:p.startingWeightKg,targetWeeklyChangeKg:p.weeklyKg,
   dailyTargets:p.dailyTargets,trainingDayTargets:p.trainingDayTargets,
   restDayTargets:p.restDayTargets,notes:p.notes
 })+'\n\`\`\`').join('\n');
 const parsed=parsePhaseBaselinePlanMarkdown(blocks);
 assert.equal(parsed.phases.length,3);
 assert.equal(parsed.phases[0].endDate,'2026-12-06');
 assert.equal(parsed.phases[1].startDate,'2026-12-07');
 assert.equal(parsed.phases[2].endDate,'2027-07-11');
});

test('coaching adjustments are evidence gated and never mutate programme targets',()=>{
 const baseline=goalPhase('lean').trainingDayTargets;
 const shallow=cycleAdjustmentReview({goal:'lean',phaseDays:4,loggedMacroDays:0,weighIns:1,weeklyKg:0});
 assert.equal(shallow.status,'building');
 const flagged=cycleAdjustmentReview({goal:'lean',phaseDays:17,loggedMacroDays:12,
   weighIns:5,weeklyKg:-0.05,comparableLifts:3,medianStrengthChangePct:-1.5});
 assert.equal(flagged.status,'review');
 assert.ok(flagged.message.includes('+100–150'));
 const cut=cycleAdjustmentReview({goal:'cut',phaseDays:18,loggedMacroDays:11,
   weighIns:5,weeklyKg:0.06});
 assert.equal(cut.status,'review');
 assert.deepEqual(goalPhase('lean').trainingDayTargets,baseline);
});
