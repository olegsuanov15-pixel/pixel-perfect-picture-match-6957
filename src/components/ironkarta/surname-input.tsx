import {useId, useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {catalogQuery} from '@/lib/catalog-query';
import {knownFamily, surnamePrefixHits} from '@/lib/family-normalization';

export function SurnameInput({name,label,initial='',required=false,onValue}:{name:string;label:string;initial?:string;required?:boolean;onValue?:(value:string)=>void}) {
 const [value,setValueState]=useState(initial);
 const [open,setOpen]=useState(false);
 const listId=useId();
 const setValue=(next:string)=>{setValueState(next);onValue?.(next);};
 const {data}=useQuery(catalogQuery("", "names"));
 const families=data?.allFamilies??[];
 const known=knownFamily(families,value);
 const hits=open && value.trim() && !known ? surnamePrefixHits(families,value) : [];
 return <div className="place-field mb-4"><label className="field"><span>{label}</span><input name={name} placeholder="Например, Суановы" value={value} required={required} maxLength={100} autoComplete="off" role="combobox" aria-expanded={hits.length>0} aria-controls={listId} aria-autocomplete="list" onFocus={()=>setOpen(true)} onChange={e=>{setValue(e.target.value);setOpen(true);}} onBlur={()=>window.setTimeout(()=>setOpen(false),120)}/></label>{hits.length>0&&<ul id={listId} className="place-suggest" role="listbox">{hits.map(family=><li key={family.id}><button type="button" role="option" onMouseDown={e=>e.preventDefault()} onClick={()=>{setValue(family.name);setOpen(false);}}>{family.name}</button></li>)}</ul>}</div>;
}
