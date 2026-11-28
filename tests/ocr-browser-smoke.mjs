import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';

const htmlPath = resolve('ocr-smoke.html');
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><span id="status">starting</span><script type="module">
import { testLocalOcrEngine } from './ocr-engine.js';
try {
 const result=await testLocalOcrEngine({onProgress:m=>{
   document.getElementById('status').textContent=String(m.status||'running');
 }});
 window.__ocrSmoke={ok:true, text:result.text};
} catch(error) {
 window.__ocrSmoke={ok:false,error:String(error?.stack||error)};
}
</script></body></html>`;
const server = spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try {
 await writeFile(htmlPath,html);
 const chrome=process.env.CHROME_BIN || '/usr/bin/google-chrome';
 browser = await chromium.launch({headless:true,executablePath:chrome,args:['--no-sandbox']});
 const page = await browser.newPage();
 page.on('pageerror',error=>console.error('OCR_BROWSER_ERROR',error.message));
 page.on('console',message=>{if(message.type()==='error')console.error('OCR_CONSOLE',message.text());});
 for(let attempt=0;attempt<15;attempt++){
   try {await page.goto('http://127.0.0.1:8765/ocr-smoke.html',{waitUntil:'domcontentloaded',timeout:3000});break;}
   catch(error){if(attempt===14)throw error;await new Promise(resolve=>setTimeout(resolve,500));}
 }
 const result=await page.waitForFunction(()=>window.__ocrSmoke||null,null,{timeout:100000}).then(handle=>handle.jsonValue());
 console.log('OCR_BROWSER_SMOKE',result);
 if(!result?.ok)throw new Error('Browser OCR failed: '+String(result?.error||'No OCR result'));
 await browser.close();browser=null;
} finally {
 if(browser)await browser.close();
 server.kill();
 await unlink(htmlPath).catch(()=>{});
}
