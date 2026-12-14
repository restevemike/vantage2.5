import { runExperimentalOcr, testLocalOcrEngine } from "./ocr-engine.js?v=1.6.9&rev=device2";
import { parseVitalsScreenText } from "./flow-vitals-parser.js?v=1.6.9";

const $ = selector => document.querySelector(selector);
const configs = {
  Weight: {
    kind: "scales", prefix: "flowWeightOcr",
    fields: [["weight", "Body weight (kg)", 20, 400, "0.01"]],
    section: "#flowWeightSection", name: "Weight"
  },
  Bp: {
    kind: "bp", prefix: "flowBpOcr",
    fields: [["systolic", "Systolic SYS (mmHg)", 50, 260, "1"],
             ["diastolic", "Diastolic DIA (mmHg)", 30, 180, "1"],
             ["pulse", "Cuff pulse PUL (bpm) — optional", 20, 220, "1"]],
    section: "#flowBpSection", name: "Blood pressure"
  }
};
const sessions = new Map();
const badges = new Map();
const get = (cfg, suffix) => $("#" + cfg.prefix + suffix);
const readNumber = input => input && input.value.trim() !== "" && Number.isFinite(Number(input.value)) ? Number(input.value) : null;
function showReview(cfg, reading, note = "") {
  const host = get(cfg, "Review");
  if (!host) return;
  host.replaceChildren();
  const intro = document.createElement("p");
  intro.className = "flow-ocr-review-hint";
  intro.textContent = note || "Check the screenshot and correct anything the OCR misread. Only confirmed values are applied.";
  host.append(intro);
  for (const [field, label, min, max, step] of cfg.fields) {
    const wrap = document.createElement("label");
    wrap.className = "flow-ocr-field";
    wrap.textContent = label;
    const input = document.createElement("input");
    input.name = field;
    input.type = "number";
    input.inputMode = "decimal";
    input.min = String(min); input.max = String(max); input.step = step;
    if (reading?.values?.[field] != null) {
      input.value = String(reading.values[field]);
      wrap.classList.add("flow-ocr-detected");
    }
    wrap.append(input);
    host.append(wrap);
  }
  const warnings = document.createElement("p");
  warnings.className = "flow-ocr-review-warnings";
  warnings.textContent = (reading?.warnings || []).join(" ");
  host.append(warnings);
  host.hidden = false;
  get(cfg,"Confirm").disabled = false;
}
function setImage(cfg, file) {
  const current=sessions.get(cfg.kind);
  if (current?.url) URL.revokeObjectURL(current.url);
  const url=file ? URL.createObjectURL(file) : null;
  sessions.set(cfg.kind, {file,url,recognized:null});
  const image=get(cfg,"Preview");
  const crop=get(cfg,'CropControls');if(crop)crop.hidden=!url;
  image.hidden=!url;
  if (url) image.src=url; else image.removeAttribute("src");
  get(cfg,"Raw").textContent="No OCR text yet.";
  get(cfg,"Confirm").disabled=!file;
  get(cfg,"Review").hidden=!file;
  if(file) showReview(cfg, null, "Screenshot loaded. Run OCR, or enter the readings yourself and confirm.");
  get(cfg,"Status").textContent=file ? file.name+" selected. Run OCR or enter values in review fields." : "No screenshot selected.";
}
// A user-selected field and area avoids mistaking another body-composition or cuff number for the reading.
function bindCrop(cfg){
 const image=get(cfg,'Preview'),wrap=document.createElement('div');
 wrap.className='flow-ocr-crop-wrap';image.before(wrap);wrap.append(image);
 const marker=document.createElement('div');marker.className='flow-ocr-crop-marker';marker.hidden=true;wrap.append(marker);
 const controls=document.createElement('div');controls.className='flow-ocr-crop-controls';controls.hidden=true;controls.id=cfg.prefix+'CropControls';
 const label=document.createElement('label');label.textContent='Read individual display field';
 const select=document.createElement('select');select.id=cfg.prefix+'CropField';
 for(const [field,name] of cfg.fields){const o=document.createElement('option');o.value=field;o.textContent=name;select.append(o);}
 label.append(select);controls.append(label);
 const unit=document.createElement('select');
 if(cfg.kind==='scales'){const ul=document.createElement('label');ul.textContent='Unit displayed on scale';for(const u of ['kg','lb']){const o=document.createElement('option');o.value=u;o.textContent=u;unit.append(o);}ul.append(unit);controls.append(ul);}
 const choose=document.createElement('button');choose.type='button';choose.className='button button-ghost button-wide';choose.textContent='Select digits on photo';controls.append(choose);
 const read=document.createElement('button');read.type='button';read.className='button button-ghost button-wide';read.textContent='Read selected digits';read.disabled=true;controls.append(read);
 const hint=document.createElement('p');hint.className='medical-note';hint.textContent='Choose the field, then drag around only its digits on the photo. OCR suggestions still require verification.';controls.append(hint);
 wrap.after(controls);
 let start=null,region=null,armed=false;
 const reset=()=>{start=null;region=null;armed=false;marker.hidden=true;read.disabled=true;image.classList.remove('crop-active');};
 image.addEventListener('load',()=>{reset();controls.hidden=image.hidden;});
 choose.onclick=()=>{reset();armed=true;image.classList.add('crop-active');get(cfg,'Status').textContent='Drag a rectangle tightly around the '+select.selectedOptions[0].textContent+' digits.';image.scrollIntoView({block:'center',behavior:'smooth'});};
 function pos(e){const r=image.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),y:Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))};}
 function move(e){const p=pos(e),r=image.getBoundingClientRect(),wr=wrap.getBoundingClientRect();region={x:Math.min(p.x,start.x),y:Math.min(p.y,start.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y)};Object.assign(marker.style,{left:(r.left-wr.left+region.x*r.width)+'px',top:(r.top-wr.top+region.y*r.height)+'px',width:(region.w*r.width)+'px',height:(region.h*r.height)+'px'});marker.hidden=false;}
 image.addEventListener('pointerdown',e=>{if(!armed)return;e.preventDefault();start=pos(e);image.setPointerCapture(e.pointerId);move(e);});
 image.addEventListener('pointermove',e=>{if(start){e.preventDefault();move(e);}});
 image.addEventListener('pointerup',e=>{if(!start)return;move(e);start=null;armed=false;image.classList.remove('crop-active');read.disabled=!(region.w>.02&&region.h>.02);get(cfg,'Status').textContent=read.disabled?'Selection too small. Try again.':'Area selected. Tap Read selected digits.';});
 image.addEventListener('pointercancel',reset);
 read.onclick=async()=>{
   const current=sessions.get(cfg.kind),field=select.value,range=cfg.fields.find(f=>f[0]===field);
   if(!current?.file||!region||current.busy)return;
   current.busy=true;read.disabled=true;get(cfg,'Run').disabled=true;get(cfg,'Confirm').disabled=true;
   try{
     const result=await runExperimentalOcr(current.file,{deviceMode:true,numericCrop:{...region},onProgress:p=>{get(cfg,'Status').textContent=p.status+' '+Math.round(p.progress*100)+'%';}});
     if(sessions.get(cfg.kind)!==current)return;
     const candidates=(result.candidates||[result]).map(c=>({...c,clean:String(c.text||'').trim().replace(',','.')})).filter(c=>field==='weight'?/^\d{2,3}(?:\.\d{1,2})?$/.test(c.clean):/^\d{2,3}$/.test(c.clean)).map(c=>({...c,reading:Number(c.clean)/(field==='weight'&&unit.value==='lb'?2.2046226218:1)})).filter(c=>c.reading>=range[2]&&c.reading<=range[3]);
     const distinct=[...new Set(candidates.map(c=>Math.round(c.reading*100)/100))];
     get(cfg,'Raw').textContent+=(result.candidates||[result]).map(c=>'\nCrop '+field+' / '+(c.pass||'OCR')+': '+c.text).join('');
     if(distinct.length!==1){get(cfg,'Status').textContent=distinct.length?'OCR passes disagree. Enter the visible value manually.':'No reliable number in this crop. Try a tighter selection or enter it manually.';return;}
     const input=get(cfg,'Review').querySelector('input[name="'+field+'"]');
     if(input){input.value=String(distinct[0]);input.closest('label')?.classList.add('flow-ocr-detected');}
     get(cfg,'Status').textContent='Suggested '+range[1]+': '+distinct[0]+'. Verify the digits and units before confirming.';
   }catch(e){get(cfg,'Status').textContent='Selected-area OCR failed: '+String(e?.message||e);}
   finally{current.busy=false;read.disabled=false;get(cfg,'Run').disabled=false;if(sessions.get(cfg.kind)===current)get(cfg,'Confirm').disabled=false;}
 };
}

function score(result, cfg, confidence) {
  const count=cfg.fields.filter(([name])=>result.values[name]!=null).length;
  const needed=cfg.kind==="bp"&&result.values.systolic!=null&&result.values.diastolic!=null ? 4 : 0;
  return count*10+needed+Math.min(Number(confidence)||0,100)/100;
}
async function recognise(cfg) {
  const current=sessions.get(cfg.kind);
  const status=get(cfg,"Status");
  if (!current?.file) {status.textContent="Choose a "+cfg.name.toLowerCase()+" screenshot first.";return;}
  if(current.file.size>12*1024*1024) {status.textContent="Image exceeds 12 MB. Use a smaller screenshot or image.";return;}
  if(current.busy)return;current.busy=true;
  const button=get(cfg,"Run");
  button.disabled=true;
  get(cfg,"Confirm").disabled=true;
  status.textContent="Preparing OCR…";
  try {
    const response=await runExperimentalOcr(current.file, {
      deviceMode:true,
      onProgress: progress=> { status.textContent=String(progress.status||"Reading image")+" "+Math.round(Number(progress.progress||0)*100)+"%"; }
    });
    if(sessions.get(cfg.kind)!==current){return;} // Don't apply results to a newly selected image.
    const candidates=(response.candidates?.length?response.candidates:[response]).map(item=>{
      const parsed=parseVitalsScreenText(item.text||"",cfg.kind);
      return {text:item.text||"",confidence:Number(item.confidence||0),parsed,score:score(parsed,cfg,item.confidence)};
    }).sort((a,b)=>b.score-a.score);
    const best=candidates[0]||{text:"",confidence:0,parsed:parseVitalsScreenText("",cfg.kind),score:0};
    // The two OCR passes can each read different parts of a cuff display.
    // Keep the best SYS/DIA pair, but recover an explicitly labelled pulse
    // from another pass when the selected candidate missed it.
    if (cfg.kind==="bp" && best.parsed.values.pulse==null && best.parsed.values.systolic!=null && best.parsed.values.diastolic!=null) {
      const pulseFromOther=candidates.slice(1).find(candidate=>
        candidate.parsed.values.pulse!=null &&
        /\b(?:PUL(?:SE)?|BPM|PR|HEART\s*RATE|HR)\b|[♥❤♡]|\/\s*min\b/i.test(candidate.text) &&
        (candidate.parsed.values.systolic==null || candidate.parsed.values.systolic===best.parsed.values.systolic) &&
        (candidate.parsed.values.diastolic==null || candidate.parsed.values.diastolic===best.parsed.values.diastolic)
      );
      if(pulseFromOther){
        best.parsed.values.pulse=pulseFromOther.parsed.values.pulse;
        best.parsed.warnings.push("Pulse recovered from the alternate OCR pass; verify the BPM on the cuff before confirmation.");
      }
    }
    current.recognized=best;
    get(cfg,"Raw").textContent=candidates.map((item,i)=>"Pass "+(i+1)+" · "+Math.round(item.confidence)+"% confidence\n"+(item.text||"(No readable text found)")).join("\n\n");
    // Never wipe a manual entry or promote conflicting candidate readings.
    const values={...best.parsed.values};
    for(const [field] of cfg.fields){
      const found=[...new Set(candidates.map(c=>c.parsed.values[field]).filter(v=>v!=null))];
      if(found.length>1){delete values[field];best.parsed.warnings.push('OCR passes disagree on '+field+'; use the crop or manual review.');}
      const existing=readNumber(get(cfg,'Review').querySelector('input[name="'+field+'"]'));
      if(existing!=null)values[field]=existing;
    }
    showReview(cfg,{...best.parsed,values});
    const matches=Object.keys(values).length;
    status.textContent=matches ?
      cfg.name+" OCR found "+matches+" value(s) ("+Math.round(best.confidence)+"% text confidence). "+
      (cfg.kind==="bp" && best.parsed.values.pulse==null ? "SYS/DIA recognised, but cuff pulse/BPM needs manual confirmation. " : "")+
      "Confirm each field against the screenshot." :
      "OCR did not recognise the values. The review fields remain editable: enter what you see and confirm.";
  } catch(error) {
    if(sessions.get(cfg.kind)!==current)return;
    get(cfg,"Confirm").disabled=false; // keep existing manual review values
    status.textContent="OCR could not read this image: "+String(error?.message||error)+". Run the OCR engine self-test to distinguish engine loading from image recognition. You can enter the values manually.";
    get(cfg,"Raw").textContent=String(error?.message||error);
  } finally { current.busy=false;button.disabled=false;if(sessions.get(cfg.kind)===current)get(cfg,'Confirm').disabled=false; }
}
function highlight(field, value, source) {
  const form=$("#vitalsForm");
  const input=form?.elements.namedItem(field);
  if(!input)return;
  input.value=String(value);
  const label=input.closest("label");
  input.classList.add("flow-ocr-confirmed-input");
  if (label) {
    label.classList.add("flow-ocr-confirmed-label");
    let tag=label.querySelector(".flow-ocr-confirmed-tag");
    if(!tag){tag=document.createElement("span");tag.className="flow-ocr-confirmed-tag";label.append(tag);}
    tag.textContent="✓ Confirmed "+source+" · not saved yet";
    badges.set(field,tag);
  }
}
function confirmReadings(cfg) {
  const status=get(cfg,"Status"), form=$("#vitalsForm"), host=get(cfg,"Review");
  if(!form||!host||host.hidden){status.textContent="Choose a screenshot and review it first.";return;}
  const values={};
  for(const [field,label,min,max] of cfg.fields) {
    const input=host.querySelector('input[name="'+field+'"]');
    const value=readNumber(input);
    if(value==null){
      if(field==="pulse")continue;
      status.textContent="Please confirm "+label+" before applying.";
      return;
    }
    if(value<min||value>max){
      status.textContent=label+" is out of range — check the screenshot.";
      return;
    }
    values[field]=value;
  }
  if(cfg.kind==="bp" && values.systolic<=values.diastolic){
    status.textContent="SYS must be above DIA. Check the cuff image before confirming.";
    return;
  }
  const different=Object.entries(values).filter(([field,value])=>{
    const old=form.elements.namedItem(field);
    return old?.value?.trim() && Number(old.value)!==value;
  }).map(([field])=>field);
  if(different.length&&!window.confirm("Replace existing Vitals entries for "+different.join(", ")+"? Your other vitals will not change."))return;
  for(const [field,value] of Object.entries(values)) highlight(field,value,cfg.kind==="bp"?"cuff":"scales");
  form.dispatchEvent(new Event("input",{bubbles:true}));
  const summary=$("#flowOcrAppliedSummary");
  summary.hidden=false;
  const confirmation=cfg.kind==="bp"
    ? "BP "+values.systolic+"/"+values.diastolic+(values.pulse==null?"":" · cuff pulse "+values.pulse+" bpm")
    : "Weight "+values.weight+" kg";
  const messages=summary.dataset.confirmed ? summary.dataset.confirmed.split(" | ") : [];
  const withoutKind=messages.filter(m=>!m.startsWith(cfg.kind==="bp"?"BP ":"Weight "));
  withoutKind.push(confirmation);
  summary.dataset.confirmed=withoutKind.join(" | ");
  summary.textContent="✓ Confirmed from screenshot: "+summary.dataset.confirmed+". Fields highlighted below. Review the date and tap Save vitals to record.";
  status.textContent=confirmation+" confirmed and highlighted in Vitals. Not saved until you tap Save vitals.";
  const first=form.elements.namedItem(cfg.fields[0][0]);
  first?.closest("label")?.scrollIntoView({behavior:"smooth",block:"center"});
}
function clearHighlights(){
  document.querySelectorAll(".flow-ocr-confirmed-input").forEach(node=>node.classList.remove("flow-ocr-confirmed-input"));
  document.querySelectorAll(".flow-ocr-confirmed-label").forEach(node=>node.classList.remove("flow-ocr-confirmed-label"));
  document.querySelectorAll(".flow-ocr-confirmed-tag").forEach(node=>node.remove());
  const summary=$("#flowOcrAppliedSummary");
  if(summary){summary.hidden=true;summary.textContent="";delete summary.dataset.confirmed;}
  badges.clear();
}
function init(){
  if(!$("#flowWeightOcrInput")||!$("#flowBpOcrInput"))return;
  for(const [key,cfg] of Object.entries(configs)) {
    bindCrop(cfg);
    get(cfg,"Input").addEventListener("change",event=>setImage(cfg,event.target.files?.[0]||null));
    get(cfg,"Run").addEventListener("click",()=>void recognise(cfg));
    get(cfg,"Confirm").addEventListener("click",()=>confirmReadings(cfg));
    if(key==="Weight")$("#flowOpenWeight")?.addEventListener("click",()=>setTimeout(()=>$(cfg.section)?.scrollIntoView({behavior:"smooth",block:"start"}),150));
    if(key==="Bp")$("#flowOpenBp")?.addEventListener("click",()=>setTimeout(()=>$(cfg.section)?.scrollIntoView({behavior:"smooth",block:"start"}),150));
  }
  $("#flowOcrSelfTest")?.addEventListener("click", async () => {
    const button=$("#flowOcrSelfTest"),status=$("#flowOcrSelfTestStatus");
    button.disabled=true;
    status.textContent="Loading OCR diagnostics…";
    try {
      const result=await testLocalOcrEngine({onProgress:message=>{
        status.textContent=String(message.status||"Testing") + " " + Math.round(Number(message.progress||0)*100) + "%";
      }});
      status.textContent="OCR engine passed on this device: "+result.text.replace(/\s+/g," ").slice(0,90);
    } catch(error){
      status.textContent="OCR engine failed: "+String(error?.message||error)+
        ". Keep this message for troubleshooting; existing vitals are unaffected.";
    } finally {button.disabled=false;}
  });
  $("#vitalsForm")?.elements.namedItem("date")?.addEventListener("change",clearHighlights);
  window.addEventListener("vantage-vitals-saved",()=>{
    for(const tag of badges.values())tag.textContent=tag.textContent.replace("not saved yet","saved");
    const summary=$("#flowOcrAppliedSummary");
    if(summary&&!summary.hidden)summary.textContent=summary.textContent.replace("tap Save vitals to record","readings saved");
  });
  window.addEventListener("pagehide",()=>{
    for(const item of sessions.values())if(item.url)URL.revokeObjectURL(item.url);
  },{once:true});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
