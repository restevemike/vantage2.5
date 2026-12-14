import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyTrendSeries,buildLegacyComparison} from '../legacy-review.js';
import {summarizeWorkoutCapture} from '../noop-metrics.js';
import {parseCroppedDisplayCandidates} from '../flow-vitals-parser.js';
import {readFile} from 'node:fs/promises';
test('Legacy plots actual dates and leaves missing readings null',()=>{
 const report=buildLegacyComparison({end:'2026-12-12',mode:'week',vitals:[{date:'2026-12-10',hrv:31},{date:'2026-12-12',hrv:40}]});
 const rows=legacyTrendSeries(report.currentDays,'hrv');
 assert.equal(rows.length,7);assert.equal(rows.at(-3).value,31);assert.equal(rows.at(-2).value,null);assert.equal(rows.at(-1).value,40);
 assert.equal(rows.at(-1).date,'2026-12-12');
});
test('workout HR excludes out-of-window and duplicate samples and tracks gaps',()=>{
 const t=Date.parse('2026-12-12T14:00:00Z');
 const captured=summarizeWorkoutCapture([{ts:t-1,bpm:200},{ts:t,bpm:70},{ts:t+1000,bpm:80},{ts:t+1000,bpm:90},{ts:t+30000,bpm:130},{ts:t+31000,bpm:100},{ts:t+41000,bpm:200}],t,t+40000);
 assert.deepEqual(captured.summary,{count:4,average:98,peak:130,minimum:70});
 assert.equal(captured.coverageSeconds,2);assert.equal(captured.gapCount,1);
 assert.equal(summarizeWorkoutCapture([{ts:t-1,bpm:80}],t,t+1000),null);
});
test('cropped device OCR preserves units, rejects unrelated text and disagreement',()=>{
 assert.deepEqual(parseCroppedDisplayCandidates([{text:'98,45'},{text:'98.45'}],'weight'),[98.45]);
 assert.deepEqual(parseCroppedDisplayCandidates([{text:'220.46'}],'weight','lb'),[100]);
 assert.deepEqual(parseCroppedDisplayCandidates([{text:'113'},{text:'118'}],'systolic'),[113,118]);
 assert.deepEqual(parseCroppedDisplayCandidates([{text:'60 BPM'},{text:'600'},{text:'69.5'}],'pulse'),[]);
});
test('capture lifecycle is wired before saved export and background checkpoints avoid rerender',async()=>{
 const app=await readFile(new URL('../app.js',import.meta.url),'utf8');
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const ocr=await readFile(new URL('../flow-vitals-ocr.js',import.meta.url),'utf8');
 assert.match(app,/persistDraft\(\); beginWorkoutCapture\(state\.currentSession\)/);
 assert.equal((app.match(/attachCapturedWorkoutHr\(completedSession\)/g)||[]).length,3);
 assert.match(app,/event\.detail\?\.sessionId!==state\.currentSession\.id/);
 assert.match(html,/id="workoutBleConnect"/);
 assert.match(ocr,/parseCroppedDisplayCandidates\(result\.candidates/);
});
