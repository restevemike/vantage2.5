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
      weeklyKg:numeric(input.targetWeeklyChangeKg,"Weekly change magnitude",0.01,2),
      durationWeeks:numeric(input.durationWeeks,"Phase duration",1,52),
      notes:String(input.notes||"").trim().slice(0,1800),
      importedFrom:"vantage-phase-baseline-v1"
    }
  };
}
