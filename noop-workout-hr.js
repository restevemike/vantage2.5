import * as db from "./db.js?v=1.6.1";
import { cloudAuthenticatedClient } from "./cloud-sync.js?v=1.6.1";

// NOOP sends asynchronous batches. Link only timestamped HR samples to real workout windows.
// No fabricated live values, no changes to resting HR, no per-exercise attribution without timings.
const $=selector=>document.querySelector(selector);
const lastChecks=new Map();
const ms=value=>value?Date.parse(value):NaN;
const validSession=s=>Boolean(s?.id&&Number.isFinite(ms(s.startedAt))&&s.category!=="recovery");
export function summarizeNoopHr(rows,start,end){
  const samples=new Map();
  for(const row of rows||[]){
    const time=Number(row.record_key?.ts)*1000,bpm=Number(row.datum?.bpm);
    if(!Number.isFinite(time)||!Number.isFinite(bpm)||bpm<30||bpm>240||time<start||time>end)continue;
    samples.set(time,bpm);
  }
  const arr=[...samples].sort((a,b)=>a[0]-b[0]);
  if(!arr.length)return null;
  const values=arr.map(([,b])=>b);
  return {source:"NOOP self-hosted push",count:arr.length,
    avgHr:Math.round(values.reduce((a,b)=>a+b,0)/values.length),
    peakHr:Math.max(...values),minHr:Math.min(...values),
    firstSampleAt:new Date(arr[0][0]).toISOString(),
    lastSampleAt:new Date(arr.at(-1)[0]).toISOString(),
    syncedAt:new Date().toISOString(),
    windowStart:new Date(start).toISOString(),windowEnd:new Date(end).toISOString(),
    coverageSeconds:Math.round((arr.at(-1)[0]-arr[0][0])/1000)};
}
async function fetchRows(client,userId,start,end){
  const lo=Math.floor(start/1000),hi=Math.floor(end/1000);
  let rows=[],truncated=false;
  for(let page=0;page<5;page++){
    const result=await client.from("vantage_noop_records")
      .select("record_key,datum,received_at")
      .eq("user_id",userId).eq("stream","hrSample")
      .gte("record_key->>ts",String(lo)).lte("record_key->>ts",String(hi))
      .order("record_key->>ts",{ascending:true})
      .range(page*1000,page*1000+999);
    if(result.error)throw result.error;
    const batch=result.data||[];rows.push(...batch);
    if(batch.length<1000)break;
    if(page===4)truncated=true;
  }
  return {rows,truncated};
}
function draft(){
  try{return JSON.parse(localStorage.getItem("vantage-current-session")||"null");}
  catch{return null;}
}
function view(summary,status){
  const host=$("#workoutNoopHrNumbers"),notice=$("#workoutNoopHrStatus");
  if(notice)notice.textContent=status;
  if(!host)return;
  host.replaceChildren();
  if(!summary)return;
  const values=[["Samples",String(summary.count)],["Average",summary.avgHr+" bpm"],
    ["Peak",summary.peakHr+" bpm"],
    ["Latest sample",new Date(summary.lastSampleAt).toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})]];
  for(const [label,value] of values){
    const node=document.createElement("div");node.className="metric-card";
    const caption=document.createElement("span");caption.textContent=label;
    const amount=document.createElement("strong");amount.textContent=value;
    node.append(caption,amount);host.append(node);
  }
}
async function correlate(session,client,userId,{active=false,force=false}={}){
  if(!validSession(session))return session?.noopSyncedHr||null;
  const start=ms(session.startedAt),end=active?Date.now():ms(session.completedAt);
  if(!Number.isFinite(end)||end<=start)return session.noopSyncedHr||null;
  if(!force&&Date.now()-(lastChecks.get(session.id)||0)<180000)return session.noopSyncedHr||null;
  lastChecks.set(session.id,Date.now());
  const {rows,truncated}=await fetchRows(client,userId,start,end);
  const next=summarizeNoopHr(rows,start,end);
  if(!next)return session.noopSyncedHr||null;
  next.truncated=truncated;
  if(session.noopSyncedHr?.count===next.count&&session.noopSyncedHr?.lastSampleAt===next.lastSampleAt)
    return session.noopSyncedHr;
  if(active){
    window.dispatchEvent(new CustomEvent("vantage-noop-hr-summary",{detail:{sessionId:session.id,summary:next}}));
  }else{
    const existing=await db.get("sessions",session.id);
    if(existing){
      await db.put("sessions",{...existing,noopSyncedHr:next});
      window.dispatchEvent(new CustomEvent("vantage-noop-hr-updated",{detail:{sessionId:session.id}}));
    }
  }
  return next;
}
let busy=false;
async function refresh(force=false){
  if(busy)return;
  busy=true;
  const current=draft(),active=validSession(current)&&!current.completedAt;
  const visible=$("#workoutScreen")?.classList.contains("active");
  if(active&&visible)view(current.noopSyncedHr,"Checking time-matched NOOP uploads…");
  try{
    const {client,userId}=await cloudAuthenticatedClient();
    if(active){
      const summary=await correlate(current,client,userId,{active:true,force});
      if(visible){
        if(summary){
          const age=Math.max(0,Math.floor((Date.now()-ms(summary.lastSampleAt))/60000));
          view(summary,"Synced HR · last recorded sample "+age+" min ago · "+summary.count+
            " samples"+(summary.truncated?" · partial sample window":"")+". This is a delayed NOOP export, not live Bluetooth.");
        }else view(null,"No matching NOOP-pushed HR samples yet. Data normally arrives after NOOP strap sync.");
      }
    }else if(visible)view(null,"Start a workout to match NOOP HR samples by timestamp.");
    // Late-arriving exports are linked to recent completed sessions automatically.
    const saved=(await db.getAll("sessions")).filter(s=>validSession(s)&&s.completedAt&&
      Date.now()-ms(s.completedAt)<7*86400000).sort((a,b)=>ms(b.completedAt)-ms(a.completedAt)).slice(0,3);
    for(const session of saved)await correlate(session,client,userId,{force});
  }catch(error){
    if(visible&&$("#workoutNoopHrStatus"))
      $("#workoutNoopHrStatus").textContent="NOOP HR not available: "+String(error?.message||error)+
        ". Your workout is unaffected; use Bluetooth for immediate live HR.";
  }finally{busy=false;}
}
function init(){
  if(!$("#workoutNoopHrRefresh"))return;
  $("#workoutNoopHrRefresh").addEventListener("click",()=>void refresh(true));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")void refresh();});
  window.addEventListener("vantage-noop-hr-summary",event=>{
    const s=draft();
    if(!s||s.id!==event.detail?.sessionId)return;
    view(event.detail.summary,"NOOP HR linked to the active workout (synced records, not live streaming).");
  });
  window.addEventListener("vantage-workout-completed",()=>{setTimeout(()=>void refresh(true),1500);});
  window.addEventListener("vantage-workout-started",()=>void refresh(true));
  setInterval(()=>{if(document.visibilityState==="visible")void refresh();},180000);
  setTimeout(()=>void refresh(),2500);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
