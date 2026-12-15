'use client';

import { useState, type FormEvent } from 'react';
import { DAYS, MEALS, fromPercent, type Goal, type NutritionPreferences } from '../../lib/premiumNutrition';
import { SectionHeader } from './ui';

type EditorProps = { base: Goal; prefs: NutritionPreferences; onSave: (base:Goal, prefs:NutritionPreferences) => void };

export function NutritionGoalEditor({base,prefs,onSave}:EditorProps) {
  const [day,setDay] = useState('default');
  const [mode,setMode] = useState<'grams'|'percent'>('grams');
  const [draft,setDraft] = useState<Goal>(base);
  const [message,setMessage] = useState('');
  const read = (key:string) => key==='default' ? base : prefs.weekdays[Number(key)] ?? base;
  const choose = (key:string) => {setDay(key);setMode('grams');setDraft(read(key));setMessage('');};
  const save = (e:FormEvent) => {
    e.preventDefault();
    const result=mode==='percent' ? fromPercent(draft.calories,draft.protein,draft.carbs,draft.fat) : draft;
    if (!result) {setMessage('Protein, carbs, and fat must add up to 100%.');return;}
    if(day==='default') onSave(result,prefs);
    else onSave(base,{...prefs,weekdays:{...prefs.weekdays,[Number(day)]:result}});
    setMessage('Goals saved.');
  };
  return <section className="panel">
    <SectionHeader title="Daily nutrition goals" description="Set default goals or use different targets on specific days."/>
    <form onSubmit={save}>
      <div className="settings-fields">
        <label className="field"><span>Apply goals to</span><select value={day} onChange={e=>choose(e.target.value)}><option value="default">Default</option>{DAYS.map((label,i)=><option value={i} key={label}>{label}{prefs.weekdays[i]?' · custom':''}</option>)}</select></label>
        <label className="field"><span>Macro units</span><select value={mode} onChange={e=>{
          const next=e.target.value as typeof mode;
          const current=read(day);
          const energy=current.protein*4+current.carbs*4+current.fat*9;
          const p=energy?Math.round(current.protein*400/energy):30, c=energy?Math.round(current.carbs*400/energy):40;
          setDraft(next==='percent'?{...current,protein:p,carbs:c,fat:100-p-c}:current);
          setMode(next);setMessage('');
        }}><option value="grams">Grams</option><option value="percent">Percent of calories</option></select></label>
        {(['calories','protein','carbs','fat'] as const).map(k=><label className="field" key={k}><span>{k[0].toUpperCase()+k.slice(1)} ({k==='calories'?'kcal':mode==='percent'?'%':'g'})</span><input type="number" required min={k==='calories'?1:0} max={mode==='percent'&&k!=='calories'?100:100000} step="any" value={Number.isNaN(draft[k])?'':draft[k]} onChange={e=>setDraft(d=>({...d,[k]:e.target.valueAsNumber}))}/></label>)}
      </div>
      <div className="food-tool-row"><button className="button button-primary" type="submit">Save goals</button>
        {day!=='default'&&prefs.weekdays[Number(day)]&&<button className="button button-outline" type="button" onClick={()=>{const weekdays={...prefs.weekdays};delete weekdays[Number(day)];onSave(base,{...prefs,weekdays});setMode('grams');setDraft(base);setMessage('This day now uses default goals.');}}>Use default goals</button>}
      </div>
      {message&&<p className="tiny-muted" role="status">{message}</p>}
    </form>
  </section>;
}

export function NutritionDisplaySettings({base,prefs,onSave}:EditorProps) {
  return <section className="panel">
    <SectionHeader title="Diary & dashboard preferences" description="Meal targets are optional and don't change your daily goal."/>
    <div className="settings-fields">
      {MEALS.map(meal=><label key={meal} className="field"><span>{meal} target (kcal)</span><input min="1" max="100000" type="number" placeholder="No target" value={prefs.meals[meal]??''} onChange={e=>{const value=e.target.valueAsNumber;
        if(e.target.value==='') {const meals={...prefs.meals};delete meals[meal];onSave(base,{...prefs,meals});}
        else if(Number.isInteger(value)&&value>=1&&value<=100000) onSave(base,{...prefs,meals:{...prefs.meals,[meal]:value}});
      }}/></label>)}
      <label className="field"><span>Dashboard focus</span><select value={prefs.dashboard} onChange={e=>onSave(base,{...prefs,dashboard:e.target.value as NutritionPreferences['dashboard']})}><option value="macros">Macros</option><option value="heart">Macros + fiber and sodium</option><option value="carb">Macros + carbohydrate details</option></select></label>
    </div>
    <label className="activity-checkbox"><input type="checkbox" checked={prefs.netCarbs} onChange={e=>onSave(base,{...prefs,netCarbs:e.target.checked})}/><span>Show estimated net carbs. Missing fiber or sugar-alcohol data is flagged.</span></label>
  </section>;
}
