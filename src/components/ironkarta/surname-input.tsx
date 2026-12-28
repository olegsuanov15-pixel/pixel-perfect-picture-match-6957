import {useEffect, useId, useRef, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {catalogQuery} from '@/lib/catalog-query';
import {familyKey, familyMatches, knownFamily, surnamePrefixHits} from '@/lib/family-normalization';
import {supabase} from '@/integrations/supabase/client';

/** «Челехсаты, «Осетия и осетины», 2009, словарь «Осетинские фамилии», с. 891» → «Челехсаты, 2009, с. 891». */
export function shortSpellingSource(source:string){
 return source.replace(/^написание: /,'').replace(/, «Осетия и осетины»/,'').replace(/, (словарь «Осетинские фамилии»|список Чичинадзе|дополнительные сведения)/,'');
}

export function SurnameInput({name,label,initial='',required=false,onValue}:{name:string;label:string;initial?:string;required?:boolean;onValue?:(value:string)=>void}) {
 const [value,setValueState]=useState(initial);
 const [open,setOpen]=useState(false);
 const listId=useId();
 const choiceId=useId();
 const input=useRef<HTMLInputElement>(null);
 const setValue=(next:string)=>{setValueState(next);onValue?.(next);};
 const {data}=useQuery(catalogQuery("", "names"));
 const families=data?.allFamilies??[];
 const known=knownFamily(families,value);
 // Одно написание бывает у нескольких фамилий (Меладзе у Дряевых и Мелаевых): тогда человек выбирает сам.
 const matches=familyMatches(families,value);
 const ambiguous=matches.length>1;
 const key=familyKey(value);
 const sources=useQuery({
  queryKey:['family-candidates',key],
  enabled:ambiguous,
  staleTime:5*60_000,
  queryFn:async()=>{
   const result=await supabase.rpc('family_candidates',{_name:value});
   if(result.error) return {} as Record<string,string[]>;
   return Object.fromEntries((result.data??[]).map(row=>[row.family_id,row.sources])) as Record<string,string[]>;
  },
 });
 useEffect(()=>{input.current?.setCustomValidity(ambiguous?'Это написание есть у нескольких фамилий. Выберите свою.':'');},[ambiguous]);
 const hits=open && value.trim() && !known ? surnamePrefixHits(families,value) : [];
 return <div className="place-field mb-4"><label className="field"><span>{label}</span><input ref={input} name={name} placeholder="Например, Суановы" value={value} required={required} maxLength={100} autoComplete="off" role="combobox" aria-expanded={hits.length>0} aria-controls={listId} aria-autocomplete="list" aria-describedby={ambiguous?choiceId:undefined} onFocus={()=>setOpen(true)} onChange={e=>{setValue(e.target.value);setOpen(true);}} onBlur={()=>window.setTimeout(()=>setOpen(false),120)}/></label>{hits.length>0&&<ul id={listId} className="place-suggest" role="listbox">{hits.map(family=><li key={family.id}><button type="button" role="option" onMouseDown={e=>e.preventDefault()} onClick={()=>{setValue(family.name);setOpen(false);}}>{family.name}</button></li>)}</ul>}
  {ambiguous&&<div id={choiceId} className="surname-choice" role="group" aria-label="Выбор фамилии"><p>Написание «{value.trim()}» есть у нескольких фамилий. Выберите свою:</p><ul>{matches.map(family=>{const list=(sources.data?.[family.id]??[]).slice(0,2).map(shortSpellingSource);return <li key={family.id}><button type="button" onClick={()=>{setValue(family.name);setOpen(false);}}>{family.name}</button>{list.length>0&&<span className="surname-choice-source">{list.join('; ')}</span>}</li>;})}</ul></div>}
 </div>;
}
