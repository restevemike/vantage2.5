import test from 'node:test';
import assert from 'node:assert/strict';
import { compareWorkSequences, exerciseReview, progressionCounts } from '../training-comparison.js';
import { buildTrainingReview, trainingReviewMarkdown } from '../daily-training-review.js';
const date='2026-12-05';
const sets=(load,reps)=>[{setType:'Warm-up',weightKg:20,reps:12},{setType:'Work',weightKg:load,reps}];
const exercise=(load,reps)=>({name:'Barbell row',comparisonStreamId:'barbell-row-confirmed',sets:sets(load,reps)});
const current={id:'a',date,category:'strength',templateId:'t1',mode:'normal',startedAt:date+'T10:00:00Z',completedAt:date+'T11:00:00Z',exercises:[exercise(100,8)]};
const previous={...current,id:'b',date:'2026-11-28',startedAt:'2026-11-28T10:00:00Z',completedAt:'2026-11-28T11:00:00Z',exercises:[exercise(100,6)]};
test('conventional same-load extra reps improve without counting warm-ups',()=>{
 const result=compareWorkSequences(previous.exercises[0],current.exercises[0]);
 assert.equal(result.assessment,'Improved');assert.equal(result.current.length,1);
 assert.equal(compareWorkSequences(exercise(100,8),exercise(105,6)).assessment,'Mixed');
 const rows=exerciseReview(current,[current,previous]);
 assert.equal(rows[0].previousDate,previous.date);assert.equal(progressionCounts(rows).improved,1);
});
test('incompatible machine, mode or protocol is not called a regression',()=>{
 const different={...previous,exercises:[{name:'Different machine',sourceExerciseId:'different',sets:sets(100,8)}]};
 assert.match(exerciseReview(current,[different])[0].assessment,/New/);
 assert.equal(exerciseReview({...current,mode:'deload'},[previous])[0].assessment,'Not comparable');
});
test('draft does not become completed performance; safety warnings override improvement',()=>{
 const draft={...current,completedAt:null};
 const empty=buildTrainingReview({state:{sessions:[previous],currentSession:draft},date,today:date});
 assert.equal(empty.status,'Provisional');assert.equal(empty.progression,'Unknown');
 const red={...current,decision:{readinessLevel:'red'}};
 const report=buildTrainingReview({state:{sessions:[red,previous]},date,today:date});
 assert.equal(report.verdict,'Recovery priority');assert.equal(report.progression,'1 of 1');
 assert.equal(report.sections.length,8);assert.match(trainingReviewMarkdown(report),/Recovery priority/);
});
test('a missing workout is not a rest day or zero progression',()=>{
 const report=buildTrainingReview({state:{sessions:[]},date,today:date});
 assert.equal(report.status,'No session recorded');assert.equal(report.progression,'Unknown');
});
