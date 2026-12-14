import {cloudAuthenticatedClient,cloudConfig} from "./cloud-sync.js?v=1.6.1";
import * as db from "./db.js?v=1.6.1";
import {decodeHeartRateMeasurement,heartRateZone,summarizeHeartRate} from "./noop-metrics.js?v=1.6.1";

// Optional module: failures never interrupt the main VANTAGE application.
const $=selector=>document.querySelector(selector);
const show=(selector,message)=>{const el=$(selector);if(el)el.textContent=String(message);};
const value=x=>x===null||x===undefined||x===""?"—":String(x);
const moment=t=>t?new Date(t).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"}):"Never";
let tokenOnce=null,refreshing=false,liveDevice=null,liveCharacteristic=null,liveStarted=null,points=[],lastBpm=null;
async function cloud(){return await cloudAuthenticatedClient();}
function endpoint(){return (cloudConfig().url||"").replace(/\/$/,"")+"/functions/v1/vantage-noop-push";}
async function copy(text,label){try{await navigator.clipboard.writeText(text);show("#noopStatus",label+" copied.");}catch{show("#noopStatus","Copy manually from the text field.");}}
async function generateToken(){
 try{
  const {client,userId}=await cloud();
  if(!confirm("Rotate NOOP connection token? This replaces your previous token and needs updating in NOOP."))return;
  const bytes=crypto.getRandomValues(new Uint8Array(32));
  tokenOnce="vnoop_"+Array.from(bytes,x=>x.toString(16).padStart(2,"0")).join("");
  const hashed=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(tokenOnce)));
  const token_hash=Array.from(hashed,x=>x.toString(16).padStart(2,"0")).join("");
  const {error}=await client.from("vantage_noop_connections").upsert({
   user_id:userId,token_hash,enabled:true,timezone:"Europe/London",updated_at:new Date().toISOString()
  },{onConflict:"user_id"});
  if(error)throw error;
  $("#noopToken").value=tokenOnce;
  $("#noopTokenGroup").hidden=false;
  show("#noopStatus","Token ready. Copy it into NOOP's Experimental self-hosted push. It is displayed only in this page session.");
  await refresh();
 }catch(e){show("#noopStatus","Token setup failed: "+(e?.message||e));}
}
function appendLine(host,text){
 const p=document.createElement("p");p.className="medical-note";p.textContent=text;host.append(p);
}
const NOOP_DAILY_BIOMETRICS=["recovery","avgHrv","restingHr","totalSleepMin","deepMin","remMin","lightMin","respRateBpm","spo2Pct"];
function dailyCompleteness(datum){
 const d=datum||{};
 return NOOP_DAILY_BIOMETRICS.reduce((count,key)=>
  count+(typeof d[key]==="number"&&Number.isFinite(d[key])?1:0),0);
}
// Keep source records intact: on the same day prefer complete biometrics over a later sparse source.
function latestNoopDaily(rows){
 return [...(rows||[])].sort((a,b)=>
  String(b.record_key?.day||"").localeCompare(String(a.record_key?.day||""))||
  dailyCompleteness(b.datum)-dailyCompleteness(a.datum)||
  String(b.received_at||"").localeCompare(String(a.received_at||""))
 )[0]||null;
}
function showLatest(row){
 const target=$("#noopLatest");target.replaceChildren();
 if(!row){appendLine(target,"No NOOP readings received yet. Enable push in NOOP and use Export now.");return;}
 const d=row.datum||{},date=row.record_key?.day||"Date unknown";
 appendLine(target,"Source: NOOP daily snapshot from "+date+" · "+value(row.device_id)+" (not a live remeasurement).");
 appendLine(target,"Recovery "+value(d.recovery)+"% · HRV "+value(d.avgHrv)+" ms · RHR "+value(d.restingHr)+" bpm");
 appendLine(target,"Sleep "+(d.totalSleepMin==null?"—":(Number(d.totalSleepMin)/60).toFixed(1))+" h · strain "+value(d.strain)+
 " · SpO₂ "+value(d.spo2Pct)+"% · respiratory "+value(d.respRateBpm));
}
function showReviews(rows){
 const target=$("#noopReviews");target.replaceChildren();
 if(!rows?.length){appendLine(target,"No scheduled reviews yet. They run at 07:00, 14:00 and 21:00 UK time after enabling the receiver.");return;}
 for(const row of rows.slice(0,9)){
  const s=row.summary||{},d=s.dailyMetric||{};
  const card=document.createElement("div");card.className="session-card";
  const title=document.createElement("h3");title.textContent=row.slot+" · "+row.review_date;
  card.append(title);
  appendLine(card,"Source date "+value(s.latestDailyDate)+" · "+value(s.dataStatus)+
   " · last review "+moment(row.generated_at));
  appendLine(card,"Recovery "+value(d.recovery)+"% · HRV "+value(d.avgHrv)+" ms · RHR "+value(d.restingHr)+" bpm");
  appendLine(card,"HR samples in previous four hours: "+value(s.hrSampleCount)+" · mean "+value(s.hrAverageBpm)+
   " bpm · peak "+value(s.hrPeakBpm)+" bpm");
  appendLine(card,"Prior 7-day HRV baseline: "+value(s.prior7DayAvgHrvMs)+" ms · difference "+value(s.hrvDeltaMs)+" ms.");
  target.append(card);
 }
}
async function refresh(){
 if(refreshing)return;refreshing=true;
 try{
  const {client,userId}=await cloud();
  const [conn,daily,reviews]=await Promise.all([
   client.from("vantage_noop_connections").select("enabled,last_received_at").eq("user_id",userId).maybeSingle(),
   client.from("vantage_noop_records").select("datum,record_key,received_at,device_id").eq("user_id",userId)
    .eq("stream","dailyMetric").order("received_at",{ascending:false}).limit(60),
   client.from("vantage_noop_reviews").select("review_date,slot,summary,generated_at").eq("user_id",userId)
    .order("review_date",{ascending:false}).order("generated_at",{ascending:false}).limit(18)
  ]);
  if(conn.error||daily.error||reviews.error)throw conn.error||daily.error||reviews.error;
  show("#noopConnectionInfo",conn.data?
    (conn.data.enabled?"Active":"Disabled")+" · Last NOOP upload "+moment(conn.data.last_received_at):
    "No NOOP connection configured");
  const latest=latestNoopDaily(daily.data);
  showLatest(latest);showReviews(reviews.data||[]);
  if($("#noopHomeCard")){
   $("#noopHomeCard").hidden=false;
   if(latest){
    const d=latest.datum||{};
    show("#noopHomeSummary","NOOP "+value(latest.record_key?.day)+" · Recovery "+value(d.recovery)+
     "% · HRV "+value(d.avgHrv)+" ms · RHR "+value(d.restingHr)+
     " bpm. Historical imported snapshot — not an updated live measurement.");
   }
  }
  show("#noopStatus","Cloud readings refreshed "+moment(new Date().toISOString()));
 }catch(e){show("#noopStatus","NOOP data unavailable: "+(e?.message||e)+". Check Cloud sign-in.");}
 finally{refreshing=false;}
}
// A workout owns its own timestamped BLE buffer; never attach a different session's data.
const BUFFER_KEY='vantage-noop-active-hr-v2', DEVICE_KEY='vantage-noop-ble-device';
let workoutId=null,connecting=false,lastCheckpoint=0,generation=0,lastSampleAt=null;
let disconnectHandler=null;
function stored(key){try{return localStorage.getItem(key);}catch{return null;}}
function store(key,value){try{if(value==null)localStorage.removeItem(key);else localStorage.setItem(key,value);}catch{/* recording may continue in memory */}}
const elapsed=()=>liveStarted?Math.max(0,Math.round((Date.now()-liveStarted)/1000)):0;
function renderLive(){
 const summary=summarizeHeartRate(points),fresh=lastSampleAt!=null&&Date.now()-lastSampleAt<15000;
 const connected=Boolean(liveDevice?.gatt?.connected&&liveCharacteristic);
 const bpm=fresh&&connected&&lastBpm!==null?String(lastBpm):"—";
 const maxHr=Number($("#noopMaxHr")?.value||0);
 show("#noopLiveBpm",bpm+" bpm");
 show("#noopLiveAvg",value(summary.average)+" bpm");
 show("#noopLivePeak",value(summary.peak)+" bpm");
 show("#noopLiveZone",fresh&&connected&&lastBpm!==null?heartRateZone(lastBpm,maxHr):"—");
 show("#noopLiveElapsed",liveStarted?Math.floor(elapsed()/60)+"m "+elapsed()%60+"s":"—");
 show("#noopWorkoutStatus",workoutId?(connected&&fresh?"Recording workout HR · "+bpm+" bpm · "+summary.count+" samples":
   "Workout HR: "+(connecting?"connecting":connected?"waiting for broadcast":"not connected")+" · "+summary.count+" saved samples. Enable WHOOP HR Broadcast and connect if needed."):
   connected?"Sensor connected · start a workout to record automatically.":"No workout HR recording · pair your broadcasting strap once.");
}
export function workoutHrSnapshot(session,end=Date.now()){
 if(!session?.id||workoutId!==session.id)return null;
 const start=Date.parse(session.startedAt);
 if(!Number.isFinite(start)||end<start)return null;
 const samples=points.filter(p=>p.ts>=start&&p.ts<=end);
 const summary=summarizeHeartRate(samples);
 if(!summary.count)return null;
 // Coverage counts only observed adjacent intervals; never bridge a dropout.
 let coveredSeconds=0,gaps=0;
 for(let i=1;i<samples.length;i++){const dt=(samples[i].ts-samples[i-1].ts)/1000;if(dt>0&&dt<=10)coveredSeconds+=dt;else if(dt>10)gaps++;}
 const first=samples[0].ts,last=samples.at(-1).ts;
 return {sessionId:session.id,source:"Bluetooth Heart Rate Profile",device:liveDevice?.name||'HR sensor',startedAt:new Date(first).toISOString(),endedAt:new Date(last).toISOString(),
   durationSeconds:Math.round((last-first)/1000),summary,coverageSeconds:Math.round(coveredSeconds),gapCount:gaps,
   windowStart:new Date(start).toISOString(),windowEnd:new Date(end).toISOString(),status:'recorded-samples',points:samples};
}
function draft(){try{return JSON.parse(stored('vantage-current-session')||'null');}catch{return null;}}
function checkpoint(force=false){
 if(!workoutId||(!force&&Date.now()-lastCheckpoint<15000))return;
 const s=draft();if(s?.id!==workoutId)return;
 lastCheckpoint=Date.now();
 store(BUFFER_KEY,JSON.stringify({sessionId:workoutId,points,device:liveDevice?.name||null}));
 const record=workoutHrSnapshot(s);
 if(record){const {points:raw,...summary}=record;window.dispatchEvent(new CustomEvent('vantage-noop-live-summary',{detail:summary}));}
}
function onHeartRate(event){
 const bpm=decodeHeartRateMeasurement(event.target?.value);
 if(bpm===null)return;
 lastBpm=bpm;lastSampleAt=Date.now();
 if(liveStarted){points.push({ts:lastSampleAt,bpm});if(points.length>30000)points=points.slice(-30000);checkpoint();}
 renderLive();
}
async function attachDevice(device,token){
 if(token!==generation)return false;
 if(liveCharacteristic&&liveDevice===device&&device.gatt?.connected)return true;
 if(liveCharacteristic){try{liveCharacteristic.removeEventListener('characteristicvaluechanged',onHeartRate);}catch{}liveCharacteristic=null;}
 if(liveDevice&&liveDevice!==device){try{if(disconnectHandler)liveDevice.removeEventListener('gattserverdisconnected',disconnectHandler);liveDevice.gatt?.disconnect();}catch{}}
 liveDevice=device;
 if(disconnectHandler)device.removeEventListener('gattserverdisconnected',disconnectHandler);
 disconnectHandler=()=>{if(liveDevice!==device)return;liveCharacteristic=null;lastBpm=null;lastSampleAt=null;checkpoint(true);renderLive();show('#noopLiveStatus','Disconnected; workout samples kept. VANTAGE will retry while open.');};
 device.addEventListener('gattserverdisconnected',disconnectHandler);
 const server=device.gatt.connected?device.gatt:await device.gatt.connect();
 const service=await server.getPrimaryService('heart_rate');
 const characteristic=await service.getCharacteristic('heart_rate_measurement');
 if(token!==generation){try{device.gatt.disconnect();}catch{}return false;}
 liveCharacteristic=characteristic;
 characteristic.addEventListener('characteristicvaluechanged',onHeartRate);
 await characteristic.startNotifications();
 store(DEVICE_KEY,device.id);
 show('#noopLiveStatus','Connected to '+(device.name||'heart-rate strap')+'. Workout recording is automatic after pairing.');
 return true;
}
async function connect({prompt=true}={}){
 if(connecting)return;
 connecting=true;renderLive();const token=generation;
 try{
  if(!navigator.bluetooth)throw new Error('Web Bluetooth unavailable; open the installed app in Android Chrome.');
  let device=liveDevice;
  if(prompt){show('#noopLiveStatus','Select the WHOOP broadcasting heart rate.');device=await navigator.bluetooth.requestDevice({filters:[{services:['heart_rate']}],optionalServices:['heart_rate']});}
  else if(!device){
    const devices=typeof navigator.bluetooth.getDevices==='function'?await navigator.bluetooth.getDevices():[];
    const preferred=stored(DEVICE_KEY);device=devices.find(d=>d.id===preferred)||null;
    if(!device){show('#noopLiveStatus','Pair your strap once with Connect strap; automatic reconnect depends on browser permission.');return;}
  }
  if(token!==generation)return;
  if(!liveStarted&&!workoutId){liveStarted=Date.now();points=[];}
  await attachDevice(device,token);
 }catch(e){show('#noopLiveStatus','Bluetooth connection: '+(e?.message||e));}
 finally{connecting=false;renderLive();}
}
export function beginWorkoutCapture(session){
 if(!session?.id||session.completedAt)return;
 if(workoutId!==session.id){
  generation++;workoutId=session.id;liveStarted=Date.parse(session.startedAt)||Date.now();points=[];lastCheckpoint=0;
  try{const old=JSON.parse(stored(BUFFER_KEY)||'null');if(old?.sessionId===session.id&&Array.isArray(old.points))points=old.points.filter(p=>Number.isFinite(p.ts)&&p.ts>=liveStarted&&Number.isFinite(p.bpm));}catch{}
  lastBpm=null;lastSampleAt=null;checkpoint(true);
 }
 renderLive();void connect({prompt:false});
}
export function endWorkoutCapture(sessionId){
 if(workoutId!==sessionId)return;
 generation++;workoutId=null;liveStarted=null;points=[];lastBpm=null;lastSampleAt=null;store(BUFFER_KEY,null);
 // Keep pairing permission; stop recording, disconnect to release the strap.
 const characteristic=liveCharacteristic;liveCharacteristic=null;
 try{characteristic?.removeEventListener('characteristicvaluechanged',onHeartRate);}catch{}
 try{liveDevice?.gatt?.disconnect();}catch{}
 renderLive();
}
async function stop(){
 if(!liveStarted){show('#noopLiveStatus','No active recording.');return;}
 const session=draft();
 if(workoutId&&session?.id===workoutId){
  checkpoint(true);const record=workoutHrSnapshot(session);
  // Do not delete the active workout buffer when manually pausing the sensor.
  try{liveDevice?.gatt?.disconnect();}catch{}show('#noopLiveStatus',record?'Workout samples retained; Finish workout saves them automatically.':'No live samples yet.');
  return;
 }
 const summary=summarizeHeartRate(points);
 const record={source:'Bluetooth Heart Rate Profile',device:liveDevice?.name||'HR sensor',startedAt:new Date(liveStarted).toISOString(),endedAt:new Date().toISOString(),durationSeconds:elapsed(),summary,points,reviewed:false};
 try{await db.put('settings',{key:'noop-live-hr-'+record.startedAt,value:record});}catch(e){show('#noopLiveStatus','Save failed: '+(e?.message||e));return;}
 generation++;liveStarted=null;points=[];lastBpm=null;lastSampleAt=null;try{liveDevice?.gatt?.disconnect();}catch{}renderLive();show('#noopLiveStatus','Saved '+summary.count+' standalone HR samples.');
}
function init(){
 if(!$("#noopScreen"))return;
 $("#noopEndpoint").value=endpoint();
 $("#noopCreateToken").addEventListener("click",generateToken);
 $("#noopCopyEndpoint").addEventListener("click",()=>copy($("#noopEndpoint").value,"NOOP receiver URL"));
 $("#noopCopyToken").addEventListener("click",()=>copy(tokenOnce||"","NOOP token"));
 $("#noopRefresh").addEventListener("click",refresh);
 $("#noopBleConnect").addEventListener("click",()=>void connect({prompt:true}));
 $("#workoutBleConnect")?.addEventListener("click",()=>void connect({prompt:true}));
 document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){const s=draft();if(s?.id)beginWorkoutCapture(s);}else checkpoint(true);});
 window.addEventListener("pagehide",()=>checkpoint(true));
 setInterval(()=>{if(workoutId&&document.visibilityState==="visible"&&!liveDevice?.gatt?.connected)void connect({prompt:false});},20000);
 $("#noopBleStop").addEventListener("click",stop);
 $("#noopMaxHr").addEventListener("input",renderLive);
 $('[data-nav="noop"]')?.addEventListener("click",()=>void refresh());
 window.addEventListener("vantage-cloud-auth-change",()=>{
  $("#noopEndpoint").value=endpoint();
  void refresh();
 });
 setInterval(()=>{if($("#noopScreen").classList.contains("active"))void refresh();},180000);
 setTimeout(()=>void refresh(),2500);
 setInterval(()=>{if(liveStarted)renderLive();},1000);
 renderLive();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
