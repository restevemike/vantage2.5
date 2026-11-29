import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parsePhaseBaselinePlanMarkdown} from '../phase-baseline.js';
import {MACRO_CYCLE_PHASES,resolveMacroCycle} from '../macro-cycle-plan.js';

test('bundled user-derived roadmap remains readable as three baseline blocks',async()=>{
 const md=await readFile(new URL('../VANTAGE_MACRO_CYCLE_2026_2027.md',import.meta.url),'utf8');
 const parsed=parsePhaseBaselinePlanMarkdown(md);
 assert.deepEqual(parsed.phases.map(p=>({goal:p.goal,startDate:p.startDate,endDate:p.endDate,
    dailyTargets:p.dailyTargets,trainingDayTargets:p.trainingDayTargets,restDayTargets:p.restDayTargets})),
   MACRO_CYCLE_PHASES.map(p=>({goal:p.goal,startDate:p.startDate,endDate:p.endDate,
    dailyTargets:p.dailyTargets,trainingDayTargets:p.trainingDayTargets,restDayTargets:p.restDayTargets})));
});
test('Home and Meals use the same effective programme/day resolver',async()=>{
 const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 assert.match(app,/function baselineTargetsForDate\(program,date\)/);
 assert.match(app,/function renderMacroCycleHome\(\)/);
 assert.match(app,/const dayTargets=baselineTargetsForDate\(program,today\(\)\)/);
 assert.match(app,/const phaseTarget=baselineTargetsForDate\(program,today\(\)\)/);
 for(const id of ['macroCycleHomeValues','macroCycleRoadmap','macroCycleInstallButton',
   'macroCycleAlignButton','macroCycleAdvice','phaseMacroBars'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/VANTAGE_MACRO_CYCLE_2026_2027\.md/);
});
test('No meals is not the same as having consumed zero macros',async()=>{
 const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
 assert.match(app,/Not logged/);
 assert.match(app,/No food intake is assumed/);
 assert.match(app,/hasLogs\?macroTotalsForDate\(today\(\)\):null/);
});
test('Document-derived roadmap keeps selected goal authoritative and never changes logged records',()=>{
 const p={name:'Extended Hybrid Heavy Duty · Maintenance → Lean Mass',macroCyclePlan:MACRO_CYCLE_PHASES,
   macroPhaseMode:'manual',phaseGoals:{goal:'cut'}};
 const result=resolveMacroCycle({program:p,date:'2026-11-30'});
 assert.equal(result.goalInfo.goal,'cut');
 assert.deepEqual(result.targets,MACRO_CYCLE_PHASES[2].trainingDayTargets);
});
