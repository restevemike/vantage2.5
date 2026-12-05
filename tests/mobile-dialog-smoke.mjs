import {chromium} from 'playwright-core';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const source=await readFile('index.html','utf8');
const markup=source.match(/<dialog id="replaceExerciseDialog"[\s\S]*?<\/dialog>/)?.[0];
assert.ok(markup,'Replacement dialog missing');
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||'/usr/bin/google-chrome',args:['--no-sandbox']});
try{
 for(const width of [320,360,412]){
  const page=await browser.newPage({viewport:{width,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await page.setContent('<meta name="viewport" content="width=device-width,initial-scale=1">'+markup);
  await page.addStyleTag({path:'styles.css'});
  const result=await page.evaluate(()=>{
   document.querySelector('#replaceExercisePhaseLabel').textContent='For this training phase · Current VANTAGE routine and subsequent sessions';
   const d=document.querySelector('#replaceExerciseDialog');d.showModal();
   const box=d.getBoundingClientRect();
   return {width:innerWidth,dialogLeft:box.left,dialogRight:box.right,labels:[...d.querySelectorAll('.phase-scope-options label')].map(el=>{
     const r=el.getBoundingClientRect(),i=el.querySelector('input').getBoundingClientRect();
     const range=document.createRange();range.selectNodeContents(el);const rects=[...range.getClientRects()];
     return {left:r.left,right:r.right,radioWidth:i.width,contentRight:Math.max(...rects.map(x=>x.right)),contentLeft:Math.min(...rects.map(x=>x.left))};
   })};
  });
  assert.ok(result.dialogLeft>=-1&&result.dialogRight<=result.width+1,JSON.stringify(result));
  for(const label of result.labels){
    assert.ok(label.radioWidth<=24,JSON.stringify(label));
    assert.ok(label.contentRight<=label.right+1&&label.contentLeft>=label.left-1,JSON.stringify(label));
  }
  await page.locator('#replaceExerciseScopePhase').check();
  assert.ok(await page.locator('#replaceExerciseScopePhase').isChecked());
  await page.close();
 }
 console.log('Mobile exercise substitution dialogue passed at 320, 360 and 412 px');
}finally{await browser.close();}
