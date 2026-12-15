'use client';

import { useState, type FormEvent } from 'react';
import { validDay, type Goal } from '../../lib/premiumNutrition';
import { BottomSheet } from './BottomSheet';

export function FastMacroLog({open,onClose,date,meal,onAdd}: {
  open:boolean;onClose:()=>void;date:string;meal:string;
  onAdd:(row: Goal & {name:string;time?:string;dates:string[]})=>void;
}) {
  const [dates,setDates]=useState<string[]>([date]);
  const [error,setError]=useState('');
  const submit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    const values=new FormData(e.currentTarget);
    const cleanDates=[...new Set(dates)];
    if(!cleanDates.every(validDay)){setError('Choose a valid date for every entry.');return;}
    const num=(key:string)=>Number(values.get(key)||0);
    onAdd({name:String(values.get('name')||'').trim()||'Quick add',calories:num('calories'),protein:num('protein'),carbs:num('carbs'),fat:num('fat'),time:String(values.get('time')||'')||undefined,dates:cleanDates});
  };
  return <BottomSheet open={open} onClose={onClose} title="Quick add macros">
    <form onSubmit={submit} className="custom-form">
      <p className="tiny-muted">Save the same entry to {meal} on one or more dates. Enter the nutrition from your label.</p>
      <label className="field"><span>Entry name (optional)</span><input name="name" maxLength={100} placeholder="Quick add"/></label>
      <div className="settings-fields">
      {(['calories','protein','carbs','fat'] as const).map(k=><label className="field" key={k}><span>{k[0].toUpperCase()+k.slice(1)} ({k==='calories'?'kcal':'g'})</span><input name={k} required={k==='calories'} type="number" min="0" max="100000" step="0.1" defaultValue={k==='calories'?undefined:0}/></label>)}
      </div>
      <label className="field"><span>Time eaten (optional)</span><input type="time" name="time"/></label>
      {dates.map((d,i)=><div className="field-row" key={i}><label className="field"><span>Date {i+1}</span><input type="date" required value={d} onChange={e=>setDates(ds=>ds.map((v,j)=>i===j?e.target.value:v))}/></label>
        {i>0&&<button type="button" className="button button-outline" onClick={()=>setDates(ds=>ds.filter((_,j)=>i!==j))} aria-label={'Remove date '+(i+1)}>Remove</button>}</div>)}
      {dates.length<14&&<button type="button" className="button button-outline" onClick={()=>setDates(d=>[...d,''])}>Add another date</button>}
      {error&&<p role="alert">{error}</p>}
      <button type="submit" className="button button-primary full">Save {new Set(dates.filter(validDay)).size || 1} {dates.length===1?'entry':'dates'}</button>
    </form>
  </BottomSheet>;
}
