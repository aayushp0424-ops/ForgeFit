'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { SectionHeader } from './ui';

function useLocal<T>(key:string, fallback:T) {
  const [value,setValue]=useState(fallback);
  const [ready,setReady]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    try {const raw=localStorage.getItem(key);if(raw)setValue(JSON.parse(raw) as T);}
    catch {setError(true);}
    setReady(true);
  },[key]);
  const save=(next:T)=>{
    try {localStorage.setItem(key,JSON.stringify(next));setError(false);}
    catch {setError(true);}
    setValue(next);
  };
  return {value,save,ready,error};
}

type Fast={active:number|null;history:{start:number;end:number}[]};
const emptyFast:Fast={active:null,history:[]};
const duration=(ms:number)=>{const mins=Math.floor(Math.max(0,ms)/60000);return `${Math.floor(mins/60)} hr ${mins%60} min`;};
export function FastingTracker() {
  const {value,save,ready,error}=useLocal('forgefit:fasting:v1',emptyFast);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    if(value.active===null)return;
    setNow(Date.now());
    const id=window.setInterval(()=>setNow(Date.now()),15000);
    return ()=>window.clearInterval(id);
  },[value.active]);
  if(!ready)return null;
  const start=value.active;
  return <section className="panel ff-block">
    <SectionHeader title="Fasting timer" description="Optional manual tracking, without scheduled prompts or fasting targets."/>
    {start===null?<button className="button button-outline" type="button" onClick={()=>{const t=Date.now();setNow(t);save({...value,active:t});}}>Start timer</button>:<>
      <p>{duration(now-start)} elapsed</p>
      <div className="food-tool-row">
        <button className="button button-primary" type="button" onClick={()=>save({active:null,history:[{start,end:Math.max(start,Date.now())},...value.history]})}>End and save</button>
        <button className="button button-outline" type="button" onClick={()=>save({...value,active:null})}>Discard timer</button>
      </div>
    </>}
    {!!value.history.length&&<ul className="history-list">{value.history.map((record,i)=><li className="history-item" key={record.start+':'+i}><span>{new Date(record.start).toLocaleString()} · {duration(record.end-record.start)}</span><button className="button button-outline" type="button" aria-label={'Remove fasting entry '+(i+1)} onClick={()=>save({...value,history:value.history.filter((_,j)=>i!==j)})}>Remove</button></li>)}</ul>}
    {error&&<p role="status">Browser storage is unavailable. Changes may not survive a reload.</p>}
  </section>;
}

type Exercise={exercise:string;sets:number;reps:number;weight:number};
type Routine={id:string;title:string;exercises:Exercise[]};
const blank=(exercise=''):Exercise=>({exercise,sets:3,reps:10,weight:0});
const starters:Routine[]=[
  {id:'full-body',title:'Full-body basics',exercises:['Goblet squat','Dumbbell row','Dumbbell floor press'].map(blank)},
  {id:'upper-body',title:'Upper-body session',exercises:['Incline push-up','Band row','Seated shoulder press'].map(blank)},
];
export function WorkoutRoutines({onLog}:{onLog:(exercises:Exercise[])=>void}) {
  const {value,save,ready,error}=useLocal('forgefit:routines:v1',starters);
  const [draft,setDraft]=useState<Routine|null>(null);
  const [session,setSession]=useState(false);
  const [message,setMessage]=useState('');
  const open=(row:Routine,run:boolean)=>{setDraft({...row,exercises:row.exercises.map(e=>({...e}))});setSession(run);setMessage('');};
  const submit=(e:FormEvent)=>{
    e.preventDefault();if(!draft)return;
    const row={...draft,title:draft.title.trim(),exercises:draft.exercises.map(ex=>({...ex,exercise:ex.exercise.trim()}))};
    if(!row.title||row.exercises.some(ex=>!ex.exercise)){setMessage('Enter a routine name and a name for each exercise.');return;}
    if(session){onLog(row.exercises);setMessage('Workout logged.');}
    else {save(value.some(r=>r.id===row.id)?value.map(r=>r.id===row.id?row:r):[...value,row]);setMessage('Routine saved.');}
    setDraft(null);
  };
  if(!ready)return null;
  return <section className="panel ff-block">
    <SectionHeader title="Workout routines" description="Start with a template or make your own. Nothing is logged until you confirm it."/>
    <div className="history-list">{value.map(row=><div className="history-item" key={row.id}><strong>{row.title}</strong><div className="food-tool-row">
      <button className="button button-outline" type="button" onClick={()=>open(row,true)} aria-label={'Start '+row.title}>Start</button>
      <button className="button button-outline" type="button" onClick={()=>open(row,false)} aria-label={'Edit '+row.title}>Edit</button>
    </div></div>)}</div>
    <button className="button button-outline" type="button" onClick={()=>open({id:globalThis.crypto?.randomUUID?.()??String(Date.now()),title:'',exercises:[blank()]},false)}>New routine</button>
    {draft&&<form className="custom-form" onSubmit={submit}>
      <h3>{session?'Review completed workout':'Edit routine'}</h3>
      <label className="field"><span>Routine name</span><input required maxLength={80} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      {draft.exercises.map((ex,i)=>{
        const update=(patch:Partial<Exercise>)=>setDraft({...draft,exercises:draft.exercises.map((entry,j)=>j===i?{...entry,...patch}:entry)});
        return <fieldset key={i} className="field"><legend>Exercise {i+1}</legend>
          <label className="field"><span>Exercise name</span><input required maxLength={80} value={ex.exercise} onChange={e=>update({exercise:e.target.value})}/></label>
          <div className="settings-fields">{(['sets','reps','weight'] as const).map(key=><label className="field" key={key}><span>{key==='weight'?'Weight (lb)':key}</span><input required type="number" min={key==='weight'?0:1} max={key==='weight'?5000:500} step={key==='weight'?'any':1} value={Number.isNaN(ex[key])?'':ex[key]} onChange={e=>update({[key]:e.target.valueAsNumber})}/></label>)}</div>
          {draft.exercises.length>1&&<button className="button button-outline" type="button" onClick={()=>setDraft({...draft,exercises:draft.exercises.filter((_,j)=>i!==j)})}>Remove exercise {i+1}</button>}
        </fieldset>;
      })}
      <div className="food-tool-row">
        {draft.exercises.length<30&&<button className="button button-outline" type="button" onClick={()=>setDraft({...draft,exercises:[...draft.exercises,blank()]})}>Add exercise</button>}
        <button className="button button-primary" type="submit">{session?'Confirm and log workout':'Save routine'}</button>
        <button className="button button-outline" type="button" onClick={()=>setDraft(null)}>Cancel</button>
        {!session&&value.some(r=>r.id===draft.id)&&<button className="button button-outline" type="button" onClick={()=>{save(value.filter(r=>r.id!==draft.id));setDraft(null);setMessage('Routine removed. Workout history was not changed.');}}>Delete routine</button>}
      </div>
    </form>}
    {message&&<p role="status">{message}</p>}
    {error&&<p role="status">Browser storage is unavailable. Changes may not survive a reload.</p>}
  </section>;
}
