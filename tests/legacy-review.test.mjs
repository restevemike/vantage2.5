import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyWindows, buildLegacyComparison, legacyMarkdown } from '../legacy-review.js';
import { parsePhaseBaselineMarkdown } from '../phase-baseline.js';
const end='2026-12-05';
const session={id:'s1',date:end,category:'strength',completedAt:end+'T10:00:00Z',startedAt:end+'T09:00:00Z',exercises:[{sets:[{setType:'Warm-up',reps:10,weightKg:10},{setType:'Work',reps:8,weightKg:30}]}]};
const meal={id:'m1',date:end,calories:1000,protein:90,carbs:100,fat:20};
const vital={id:'v1',date:end,hrv:120,restingHr:61,pulse:69,weight:90};
function get(report,key){return report.metrics.find(r=>r.key===key);}
test('equal and non-overlapping comparison windows including across months',()=>{
 assert.deepEqual(legacyWindows({mode:'week',end}),{current:{start:'2026-11-29',end},previous:{start:'2026-11-22',end:'2026-11-28'},length:7});
 assert.equal(legacyWindows({mode:'month',end}).length,30);
 assert.equal(legacyWindows({mode:'period',start:'2026-12-01',end}).previous.start,'2026-11-26');
 assert.throws(()=>legacyWindows({mode:'period',start:'2026-12-06',end}));
});
test('missing dates never become zero, and source totals are not doubled',()=>{
 const report=buildLegacyComparison({end,sessions:[session,session],meals:[meal,meal],vitals:[vital],nutritionDays:[{date:end,calories:1000,targets:{calories:2000}}]});
 assert.equal(get(report,'calories').current.value,1000);
 assert.equal(get(report,'calories').current.count,1);
 assert.equal(get(report,'calories').previous.value,null);
 assert.equal(get(report,'calories').change,null);
 assert.equal(get(report,'caloriesDifference').current.value,-1000);
 assert.equal(get(report,'strengthSessions').current.value,1);
 assert.equal(get(report,'workingSets').current.value,1);
 assert.equal(get(report,'trainingMinutes').current.value,60);
 assert.equal(get(report,'pulse').current.value,69);
 assert.equal(get(report,'restingHr').current.value,61);
 assert.match(legacyMarkdown(report),/Missing values are not zero/);
});
test('rest, recovery and incomplete sessions are distinguished',()=>{
 const report=buildLegacyComparison({end,mode:'day',sessions:[
 {id:'rec',date:end,category:'recovery',completedAt:end+'T11:00:00Z',recoverySession:{durationMinutes:30},exercises:[]},
 {...session,id:'draft',completedAt:null}]});
 assert.equal(report.currentDays[0].training,'Recorded recovery');
 assert.equal(get(report,'strengthSessions').current.value,0);
 assert.equal(get(report,'trainingMinutes').current.value,0);
});
test('incomplete nutrition fields remain unknown instead of zero',()=>{
 const report=buildLegacyComparison({end,mode:'day',meals:[meal,{id:'m2',date:end,calories:200,protein:null}]});
 assert.equal(get(report,'calories').current.value,1200);
 assert.equal(get(report,'protein').current.value,null);
});
const baseline=(goal,rate)=>'\x60\x60\x60vantage-phase-baseline\n'+JSON.stringify({schema:'vantage-phase-baseline-v1',goal,phaseStartDate:'2026-12-05',targetWeeklyChangeKg:rate,dailyTargets:{calories:2600}})+'\n\x60\x60\x60';
test('zero maintenance and signed cut targets import without changing goal meaning',()=>{
 assert.equal(parsePhaseBaselineMarkdown(baseline('maintain',0)).phaseGoals.weeklyKg,null);
 assert.equal(parsePhaseBaselineMarkdown(baseline('cut',-.3)).phaseGoals.weeklyKg,.3);
 assert.throws(()=>parsePhaseBaselineMarkdown(baseline('lean',-.3)));
 assert.throws(()=>parsePhaseBaselineMarkdown(baseline('cut',-3)));
});
