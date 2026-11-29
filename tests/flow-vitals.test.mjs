import test from 'node:test';
import assert from 'node:assert/strict';
import { parseVitalsScreenText } from '../flow-vitals-parser.js';

test('weight OCR: labelled kilograms and decimal comma', () => {
 assert.equal(parseVitalsScreenText('Weight 98,45 kg','scales').values.weight,98.45);
});
test('weight OCR: unit printed in parentheses before the value', () => {
 assert.equal(parseVitalsScreenText('Weight (kg) 98.4','scales').values.weight,98.4);
});
test('weight OCR: pounds converted explicitly', () => {
 assert.ok(Math.abs(parseVitalsScreenText('WEIGHT 220 lb','scales').values.weight-99.79) < 0.02);
});
test('weight OCR: bare body fat is not a weight', () => {
 assert.equal(parseVitalsScreenText('BODY FAT 19.8 %','scales').values.weight,undefined);
});
test('BP OCR: separate SYS/DIA/PUL values', () => {
 assert.deepEqual(parseVitalsScreenText('SYS 123 DIA 78 PULSE 59','bp').values,{systolic:123,diastolic:78,pulse:59});
});
test('BP OCR: ratio format', () => {
 assert.deepEqual(parseVitalsScreenText('BP 123/76 mmHg','bp').values,{systolic:123,diastolic:76});
});
test('BP OCR: impossible SYS/DIA rejected', () => {
 assert.equal(parseVitalsScreenText('SYS 78 DIA 123','bp').values.systolic,undefined);
});
test('OCR cannot be treated as a saved vitals record', () => {
 const result=parseVitalsScreenText('SYS 121 DIA 79','bp');
 assert.ok(result.warnings.some(message=>message.includes('Confirm')));
 assert.equal(result.values.updatedAt,undefined);
});

test('weight OCR: number and unit without explicit weight label', () => {
 assert.equal(parseVitalsScreenText('89.45 kg', 'scales').values.weight,89.45);
});
test('weight OCR: single bare decimal is a reviewed guess', () => {
 const result=parseVitalsScreenText('89.45', 'scales');
 assert.equal(result.values.weight,89.45);
 assert.ok(result.warnings.some(warning=>warning.includes('guessed')));
});
test('BP OCR: stacked SYS / DIA / PULSE display', () => {
 const result=parseVitalsScreenText('SYS\n120\nDIA\n96\nPULSE\n55','bp');
 assert.deepEqual(result.values,{systolic:120,diastolic:96,pulse:55});
});
test('BP OCR: column headings followed by a row of numbers', () => {
 const result=parseVitalsScreenText('SYS DIA PUL\n120\n96\n55','bp');
 assert.deepEqual(result.values,{systolic:120,diastolic:96,pulse:55});
 assert.ok(result.warnings.some(warning=>warning.includes('column')));
});
test('BP OCR: numeric-only guess requires human review', () => {
 const result=parseVitalsScreenText('120\n96\n55','bp');
 assert.deepEqual(result.values,{systolic:120,diastolic:96,pulse:55});
 assert.ok(result.warnings.some(warning=>warning.includes('guessed')));
});

test('cuff BPM after the numerical pulse is recognised', () => {
 const v=parseVitalsScreenText('SYS 122 DIA 81 58 BPM','bp').values;
 assert.deepEqual(v,{systolic:122,diastolic:81,pulse:58});
});
test('cuff pulse supports PR and heart symbols', () => {
 for(const label of ['PR 57','♥ 57','57 ♥','HR 57','PULSE 57']) {
  const v=parseVitalsScreenText('SYS 120 DIA 78 '+label,'bp').values;
  assert.deepEqual(v,{systolic:120,diastolic:78,pulse:57},label);
 }
});
test('cuff pulse can appear on a separate row below /min label', () => {
 const v=parseVitalsScreenText('SYS 121 DIA 80\nPUL /min\n59','bp').values;
 assert.deepEqual(v,{systolic:121,diastolic:80,pulse:59});
});
test('label-free third number is a review-only pulse suggestion', () => {
 const v=parseVitalsScreenText('SYS 121 DIA 80 58','bp');
 assert.deepEqual(v.values,{systolic:121,diastolic:80,pulse:58});
 assert.ok(v.warnings.some(w=>w.toLowerCase().includes('third number')));
});
test('cuff OCR does not infer a pulse from a date/time', () => {
 const v=parseVitalsScreenText('SYS 121 DIA 80 07:35 58','bp');
 assert.equal(v.values.pulse,undefined);
});
test('cuff pulse remains separate from NOOP RHR', () => {
 const v=parseVitalsScreenText('SYS 121 DIA 80 PUL 59','bp');
 assert.deepEqual(Object.keys(v.values).sort(),['diastolic','pulse','systolic']);
});

test('PULSE on the line above does not borrow the DIA number', () => {
 const r=parseVitalsScreenText('SYS 120 DIA 78 PULSE\n57','bp');
 assert.deepEqual(r.values,{systolic:120,diastolic:78,pulse:57});
});
test('pulse displayed after numeric diastolic with heart glyph', () => {
 const r=parseVitalsScreenText('SYS 120 DIA 78 57 ♥','bp');
 assert.deepEqual(r.values,{systolic:120,diastolic:78,pulse:57});
});
