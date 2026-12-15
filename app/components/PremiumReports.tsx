"use client";

import { useMemo, useState } from "react";
import { NUTRIENTS, nutrientKeys, type Nutrients } from "../../lib/foods";
import { n, SectionHeader } from "./ui";

type Food = { id: string; name: string; date: string; meal: string; loggedAt: number; calories: number; protein: number; carbs: number; fat: number; nutrients?: Nutrients; portionLabel?: string; eatenAt?: string; servings:number };
type Workout = { exercise: string; date: string; loggedAt: number; sets: number; reps: number; weight: number; cardioCalories?:number };
type Weight = { date: string; weight: number; loggedAt: number };
type Water = { date: string; amountOz: number };
type ReportData = { foods: Food[]; workouts: Workout[]; weights: Weight[]; water: Water[]; steps: Record<string, number>; stepSources?: Record<string, string>; goals: { calories: number } };

const metrics = { calories: { label:"Calories",unit:"kcal" }, protein: { label:"Protein",unit:"g" }, carbs: { label:"Total carbohydrates",unit:"g" }, fat: { label:"Fat",unit:"g" }, ...NUTRIENTS };
type Metric = keyof typeof metrics;
const isoOffset = (date: string, offset: number) => {
  const value = new Date(date + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0,10);
};
const sum = <T,>(items: T[], pick: (item:T) => number) => items.reduce((total,item)=>total+pick(item),0);
const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : 0;
const isMacro = (metric: Metric): metric is "calories" | "protein" | "carbs" | "fat" => metric === "calories" || metric === "protein" || metric === "carbs" || metric === "fat";
const timestamp = (value: number) => Number.isFinite(value) && Number.isFinite(new Date(value).getTime()) ? new Date(value).toISOString() : "";
type Cell = string | number | undefined;

export function csvText(rows: Cell[][]) {
  return rows.map(row => row.map(value => {
    if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
    const source = value ?? "";
    // Neutralize formula triggers, including whitespace/control characters before them.
    const safe = /^[\s\u0000-\u001f]*(?:[=+\-@＝＋－＠])|^[\t\r\n]/u.test(source) ? "'" + source : source;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(",")).join("\r\n");
}

function downloadCsv(name: string, rows: Cell[][]) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", csvText(rows)], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = `forgefit-${name}.csv`;
  document.body.append(anchor); anchor.click(); anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function PremiumReports({ today, data, calorieGoalForDate }: { today: string; data: ReportData; calorieGoalForDate?: (date:string)=>number }) {
  const [endDate,setEndDate] = useState("");
  const [range,setRange] = useState<1|7>(7);
  const [metric,setMetric] = useState<Metric>("protein");
  const [exportKind,setExportKind] = useState("food");
  const end = endDate || today;
  const start = isoOffset(end,1-range);
  const days = useMemo(() => Array.from({length:range},(_,i)=>isoOffset(start,i)),[start,range]);
  const selected = useMemo(()=>data.foods.filter(item=>item.date>=start && item.date<=end),[data.foods,start,end]);
  const daily = days.map(date => {
    const foods = selected.filter(item=>item.date===date);
    return { date, count: foods.length, calories: sum(foods,item=>finite(item.calories)*item.servings), goal: calorieGoalForDate?.(date) ?? data.goals.calories };
  });
  const contributors = new Map<string, { name: string; value: number }>();
  let coverage = 0;
  for (const item of selected) {
    const value = isMacro(metric) ? item[metric] : item.nutrients?.[metric];
    if (typeof value !== "number" || !Number.isFinite(value)) continue;
    coverage++;
    const key = item.name.trim().toLocaleLowerCase();
    const existing = contributors.get(key);
    contributors.set(key, { name:existing?.name ?? item.name, value:(existing?.value ?? 0) + value*item.servings });
  }
  const ranked = [...contributors.values()].filter(item=>item.value>0).sort((a,b)=>b.value-a.value).slice(0,5);
  const workoutsInRange = data.workouts.filter(item=>item.date>=start && item.date<=end).length;
  const foodDays = daily.filter(day=>day.count>0);

  const exportData = () => {
    let rows: Cell[][];
    if(exportKind==="food") rows = [["Date","Meal","Food","Portion","Eaten time (local)","Logged at (UTC)","Calories (kcal)","Protein (g)","Carbs (g)","Fat (g)",...nutrientKeys.map(key=>NUTRIENTS[key].label+" ("+NUTRIENTS[key].unit+")")],...data.foods.map(item=>[item.date,item.meal,item.name,item.portionLabel,item.eatenAt,timestamp(item.loggedAt),item.calories*item.servings,item.protein*item.servings,item.carbs*item.servings,item.fat*item.servings,...nutrientKeys.map(key=>item.nutrients?.[key]==null?undefined:item.nutrients[key]!*item.servings)])];
    else if(exportKind==="exercise") rows = [["Date","Exercise","Sets","Reps","Weight (lb)","Cardio calories (estimated)","Logged at (UTC)"],...data.workouts.map(item=>[item.date,item.exercise,item.sets||undefined,item.reps||undefined,item.cardioCalories!=null?undefined:item.weight,item.cardioCalories,timestamp(item.loggedAt)])];
    else if(exportKind==="weight") rows = [["Date","Body weight (lb)","Logged at (UTC)"],...data.weights.map(item=>[item.date,item.weight,timestamp(item.loggedAt)])];
    else {
      const dates = [...new Set([...Object.keys(data.steps),...data.water.map(item=>item.date)])].sort();
      rows=[["Date","Steps","Step source","Water (fl oz)"],...dates.map(date=>[date,data.steps[date],data.stepSources?.[date],data.water.some(item=>item.date===date)?sum(data.water.filter(item=>item.date===date),item=>finite(item.amountOz)):undefined])];
    }
    downloadCsv(exportKind,rows);
  };

  return <section className="panel ff-block">
    <SectionHeader title="Nutrition digest" description="Review any day or seven-day period. No data leaves this browser."/>
    <div className="field-row">
      <label className="field"><span>Period</span><select aria-label="Period" value={range} onChange={event=>setRange(Number(event.target.value)===1?1:7)}><option value="1">One day</option><option value="7">Seven days</option></select></label>
      <label className="field"><span>{range===1?"Report date":"Week ending"}</span><input type="date" value={end} max={today} onChange={event=>{const value=event.target.value;if(!value||(event.target.validity.valid && /^\d{4}-\d{2}-\d{2}$/.test(value)))setEndDate(value);}}/></label>
    </div>
    <p>{foodDays.length===0?"No meals logged in this period.":`${n(sum(foodDays,day=>day.calories)/foodDays.length,1)} kcal per logged day`} · {n(sum(days,date=>finite(data.steps[date])))} steps recorded · {workoutsInRange} exercise {workoutsInRange===1?"entry":"entries"}</p>
    <ul>
      {daily.map(day=><li key={day.date}><strong>{day.date}:</strong> {day.count?`${n(day.calories)} of ${n(day.goal)} kcal`:"No food logged"}</li>)}
    </ul>
    <p className="tiny-muted">Calories are food intake before any exercise credits. Comparisons use your current goal settings.</p>

    <SectionHeader title="Top food contributors" description="See which logged foods contributed most to the selected nutrient."/>
    <label className="field"><span>Nutrient</span><select aria-label="Nutrient" value={metric} onChange={event=>setMetric(event.target.value as Metric)}>{Object.entries(metrics).map(([key,item])=><option value={key} key={key}>{item.label}</option>)}</select></label>
    {ranked.length?<ol>{ranked.map(item=><li key={item.name}>{item.name}: <strong>{n(item.value,2)} {metrics[metric].unit}</strong></li>)}</ol>:<p>No positive amounts recorded for this nutrient.</p>}
    <p className="tiny-muted">{coverage} of {selected.length} food entries have this nutrient recorded. Missing amounts are not treated as zero.</p>

    <SectionHeader title="Export your data" description="Download a CSV of all dates for the selected log. Files can contain private information."/>
    <label className="field"><span>Log to export</span><select aria-label="Log to export" value={exportKind} onChange={event=>setExportKind(event.target.value)}><option value="food">Food and nutrients</option><option value="exercise">Exercise</option><option value="weight">Body weight</option><option value="activity">Steps and water</option></select></label>
    <button type="button" className="button button-outline" onClick={exportData}>Download CSV</button>
  </section>;
}
