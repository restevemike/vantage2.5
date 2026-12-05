// Strict Markdown phase baseline import. Does not change meals, vitals or workout history.
const realDate = value => {
  const text=String(value||"");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return null;
  const parsed=new Date(text+"T12:00:00Z");
  return Number.isNaN(parsed.getTime())||!parsed.toISOString().startsWith(text)?null:text;
};
const numeric=(value,key,min,max)=>{
  if(value==null||value==="")return null;
  if(typeof value!=="number"||!Number.isFinite(value)||value<min||value>max)
    throw new Error(key+" must be a number "+min+"–"+max+" or null.");
  return value;
};
function weeklyMagnitude(value,goal){
  if(value==null||value==="")return null;
  // Maintenance may be expressed as zero; a signed cut target is a direction,
  // while the existing phase model stores an absolute magnitude.
  if(typeof value==="number"&&value===0&&goal==="maintain")return null;
  if(typeof value==="number"&&value<0&&goal==="cut")value=-value;
  return numeric(value,"Weekly change magnitude",0.01,2);
}
function macroFields(raw={},label="Daily"){
  return {
    calories:numeric(raw?.calories,label+" calories",800,8000),
    protein:numeric(raw?.protein,label+" protein",0,600),
    carbs:numeric(raw?.carbs,label+" carbs",0,1000),
    fat:numeric(raw?.fat,label+" fat",0,400)
  };
}
export function parsePhaseBaselineMarkdown(source){
  const text=String(source||"");
  const fence=text.match(/```(?:vantage-phase-baseline|json)\s*([\s\S]*?)```/i);
  if(!fence)throw new Error("No vantage-phase-baseline JSON block found.");
  let input;
  try{input=JSON.parse(fence[1]);}catch{throw new Error("The phase baseline JSON is invalid.");}
  if(input?.schema!=="vantage-phase-baseline-v1")throw new Error("Wrong baseline schema: expected vantage-phase-baseline-v1.");
  if(!["cut","lean","maintain"].includes(input.goal))throw new Error("Set goal to cut, lean or maintain.");
  const start=realDate(input.phaseStartDate);
  if(!start)throw new Error("Set a real phaseStartDate in YYYY-MM-DD format.");
  const daily=macroFields(input.dailyTargets||{},"Daily");
  const training=macroFields(input.trainingDayTargets||{},"Training-day");
  const rest=macroFields(input.restDayTargets||{},"Rest-day");
  if([...Object.values(daily),...Object.values(training),...Object.values(rest)].every(v=>v==null))
    throw new Error("Enter at least one numerical macro target; null means no target.");
  return {
    name:String(input.programmeName||"").trim().slice(0,180),
    phaseStartedAt:start,
    phaseGoals:{
      goal:input.goal,macros:daily,
      trainingDayTargets:training,restDayTargets:rest,
      startingWeightKg:numeric(input.startingWeightKg,"Starting weight",20,400),
      weeklyKg:weeklyMagnitude(input.targetWeeklyChangeKg,input.goal),
      durationWeeks:numeric(input.durationWeeks,"Phase duration",1,52),
      notes:String(input.notes||"").trim().slice(0,1800),
      importedFrom:"vantage-phase-baseline-v1"
    }
  };
}

export function parsePhaseBaselinePlanMarkdown(source) {
  const content=String(source||"");
  const blocks=[...content.matchAll(/```vantage-phase-baseline\s*([\s\S]*?)```/gi)];
  if(!blocks.length)throw new Error("No vantage-phase-baseline blocks found.");
  const parsed=blocks.map(([whole])=>parsePhaseBaselineMarkdown(whole));
  const names=new Set(parsed.map(row=>row.name.trim().toLowerCase()));
  if(names.size>1)throw new Error("Baseline blocks must describe one training programme.");
  const goals=new Set();
  const entries=parsed.map(item=>{
    const g=item.phaseGoals;
    if(goals.has(g.goal))throw new Error("Duplicate phase goal: "+g.goal);
    goals.add(g.goal);
    if(!g.durationWeeks)throw new Error("Each phase requires durationWeeks.");
    const start=new Date(item.phaseStartedAt+"T12:00:00Z");
    start.setUTCDate(start.getUTCDate()+g.durationWeeks*7-1);
    return {
      goal:g.goal,
      name:({maintain:"Maintenance",lean:"Lean mass",cut:"Cut / recomp"})[g.goal],
      startDate:item.phaseStartedAt,
      endDate:start.toISOString().slice(0,10),
      durationWeeks:g.durationWeeks,
      startingWeightKg:g.startingWeightKg,weeklyKg:g.weeklyKg,
      dailyTargets:g.macros,trainingDayTargets:g.trainingDayTargets,
      restDayTargets:g.restDayTargets,notes:g.notes
    };
  }).sort((a,b)=>a.startDate.localeCompare(b.startDate));
  for(let i=1;i<entries.length;i++){
    if(entries[i].startDate<=entries[i-1].endDate)
      throw new Error("Phase dates overlap: "+entries[i-1].goal+" and "+entries[i].goal+".");
  }
  // The source's maintenance block says 1 week beginning Sunday 29 Nov,
  // while its explicit roadmap runs through Sunday 6 Dec (lean starts Mon 7 Dec).
  // Respect the next stated phase start when the gap is exactly one day.
  for(let i=0;i<entries.length-1;i++){
    const after=new Date(entries[i].endDate+"T12:00:00Z");
    after.setUTCDate(after.getUTCDate()+2);
    if(after.toISOString().slice(0,10)===entries[i+1].startDate){
      const extended=new Date(entries[i].endDate+"T12:00:00Z");
      extended.setUTCDate(extended.getUTCDate()+1);
      entries[i].endDate=extended.toISOString().slice(0,10);
    }
  }
  return {name:parsed[0].name,phases:entries};
}
