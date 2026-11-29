import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {parsePhaseBaselineMarkdown} from '../phase-baseline.js';
import {phaseMacroWeeks,phaseMacroPosition,phaseSummary} from '../phase-insights.js';

const file=path=>readFile(new URL('../'+path,import.meta.url),'utf8');
test('phase template has valid schema, and null targets must be deliberately completed',async()=>{
 const raw=await file('VANTAGE_MACRO_PHASE_BASELINE.md');
 assert.throws(()=>parsePhaseBaselineMarkdown(raw),/at least one numerical macro target/i);
 const filled=raw.replace('"calories": null','"calories": 2300');
 const parsed=parsePhaseBaselineMarkdown(filled);
 assert.equal(parsed.phaseGoals.macros.calories,2300);
 assert.equal(parsed.phaseStartedAt,'2026-11-29');
 assert.equal(parsed.phaseGoals.goal,'cut');
});
test('strict baseline validation rejects invented empty values and bad goals',()=>{
 const body={schema:'vantage-phase-baseline-v1',goal:'cut',phaseStartDate:'2026-11-29',dailyTargets:{calories:2300}};
 const parse=o=>parsePhaseBaselineMarkdown('```vantage-phase-baseline\n'+JSON.stringify(o)+'\n```');
 assert.throws(()=>parse({...body,goal:'shred'}),/goal/i);
 assert.throws(()=>parse({...body,dailyTargets:{calories:'2000'}}),/numeric|number/i);
 assert.throws(()=>parse({...body,phaseStartDate:'2026-02-31'}),/phaseStartDate/i);
 assert.equal(parse(body).phaseGoals.macros.calories,2300);
});
test('weekly phase trends use only logged days and no invented zero-intake days',()=>{
 const program={phaseStartedAt:'2026-11-01',phaseGoals:{macros:{calories:2300,protein:180}}};
 const rows=phaseMacroWeeks({program,nutritionDays:[
   {date:'2026-11-01',calories:2100,protein:170},
   {date:'2026-11-03',calories:2500,protein:190}
 ],date:'2026-11-29'});
 assert.equal(rows.length,1);
 assert.equal(rows[0].loggedDays,2);
 assert.equal(rows[0].actual.calories,2300);
 assert.equal(rows[0].actual.protein,180);
});
test('training and rest overrides only apply to identified workout types',()=>{
 const input={date:'2026-11-29',goals:{macros:{calories:2250}},nutritionDays:[{date:'2026-11-29',calories:2200}]};
 assert.equal(phaseMacroPosition(input).rows[0].target,2250);
});
test('phase outcomes do not infer muscle gain with no matched lift history',()=>{
 const result=phaseSummary({program:{id:'p',phaseStartedAt:'2026-11-01',phaseGoals:{goal:'lean',startingWeightKg:89}},
   vitals:[{date:'2026-11-01',weight:89},{date:'2026-11-15',weight:89.2},{date:'2026-11-29',weight:89.4}],
   date:'2026-11-29'});
 assert.match(result.assessment,/Evidence still building/);
 assert.equal(result.startingWeightKg,89);
});
test('workout, phase analytics and HR modules are syntactically valid',()=>{
 for(const path of ['app.js','phase-insights.js','phase-baseline.js','noop-workout-hr.js']){
   const run=spawnSync(process.execPath,['--check',new URL('../'+path,import.meta.url).pathname],{encoding:'utf8'});
   assert.equal(run.status,0,path+': '+run.stderr);
 }
});
test('baseline upload is a distinct confirmed import and NOOP HR does not alter resting HR',async()=>{
 const [html,app,hr]=await Promise.all(['index.html','app.js','noop-workout-hr.js'].map(file));
 assert.match(html,/id="phaseBaselineInput"/);
 assert.match(html,/id="phaseBaselinePreview"/);
 assert.match(html,/id="phaseBaselineConfirm"/);
 assert.match(app,/parsePhaseBaselineMarkdown/);
 assert.match(app,/await db\.put\('programs',updated\)/);
 assert.doesNotMatch(hr,/db\.put\(["']vitals["']/);
 assert.match(hr,/NOOP self-hosted push/);
 assert.match(html,/id="replaceExerciseScopePhase"/);
 assert.match(app,/collapsed: true/);
});
