/** Pure helpers for the optional NOOP/Wearable BLE dashboard. */
export function decodeHeartRateMeasurement(view) {
 if (!view || view.byteLength < 2) return null;
 const flags=view.getUint8(0);
 const is16=(flags&1)!==0;
 if(is16&&view.byteLength<3)return null;
 const bpm=is16?view.getUint16(1,true):view.getUint8(1);
 if(!Number.isInteger(bpm)||bpm<30||bpm>250)return null;
 return bpm;
}
export function heartRateZone(bpm,maxHr) {
 if(!Number.isFinite(maxHr)||maxHr<100||maxHr>240)return "No HR max set";
 const p=100*bpm/maxHr;
 return p<60?"Below zone 1":p<70?"Zone 1":p<80?"Zone 2":p<90?"Zone 3":p<100?"Zone 4":"Zone 5";
}
export function summarizeHeartRate(points) {
 const values=(Array.isArray(points)?points:[]).filter(p=>Number.isFinite(p.bpm)&&p.bpm>=30&&p.bpm<=250);
 if(!values.length)return {count:0,average:null,peak:null,minimum:null};
 return {count:values.length,average:Math.round(values.reduce((s,p)=>s+p.bpm,0)/values.length),
  peak:Math.max(...values.map(p=>p.bpm)),minimum:Math.min(...values.map(p=>p.bpm))};
}
export function reviewFreshness(review,now=Date.now()){
 const date=review?.summary?.latestDailyDate;
 if(!date)return "No daily NOOP data received";
 const end=Date.parse(date+"T23:59:59Z");
 if(!Number.isFinite(end))return "Unknown source date";
 return end<now-36*60*60*1000?"Older NOOP daily snapshot":"Latest available NOOP daily snapshot";
}

// Timestamp-bound evidence. Missing intervals are not treated as observed time.
export function summarizeWorkoutCapture(points,start,end){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return null;
 const unique=new Map();
 for(const p of Array.isArray(points)?points:[])if(Number.isFinite(p.ts)&&p.ts>=start&&p.ts<=end&&Number.isInteger(p.bpm)&&p.bpm>=30&&p.bpm<=250)unique.set(p.ts,p.bpm);
 const samples=[...unique].sort((a,b)=>a[0]-b[0]).map(([ts,bpm])=>({ts,bpm}));
 const summary=summarizeHeartRate(samples);
 if(!summary.count)return null;
 let coveredSeconds=0,gaps=0;
 for(let i=1;i<samples.length;i++){const dt=(samples[i].ts-samples[i-1].ts)/1000;if(dt>0&&dt<=10)coveredSeconds+=dt;else if(dt>10)gaps++;}
 const first=samples[0].ts,last=samples.at(-1).ts;
 return {startedAt:new Date(first).toISOString(),endedAt:new Date(last).toISOString(),durationSeconds:Math.round((last-first)/1000),summary,coverageSeconds:Math.round(coveredSeconds),gapCount:gaps,windowStart:new Date(start).toISOString(),windowEnd:new Date(end).toISOString(),points:samples};
}
