import { ExternalLink } from 'lucide-react';
import { sourceKind, sourceLinkLabel } from '@/lib/surname-rules';
export function SourceCard({card}:{card:{type:string;title:string;summary:string;source_title:string;source_url:string}}) {
  const kind=sourceKind(card);
  return <article className={`surname-source ${kind.tint}`}>
    <div className="source-type"><span>{kind.label}</span>{kind.uncertain&&<small>(не окончательный факт)</small>}</div>
    <h3>{card.title}</h3><p>{card.summary}</p>
    <div className="surname-citation"><span>Источник:</span>{card.source_url?<a href={card.source_url} target="_blank" rel="noopener noreferrer nofollow" title={card.source_title}><ExternalLink size={14}/><span>{card.source_title}<small>{sourceLinkLabel(card.source_url)}</small></span></a>:<span>{card.source_title||'Источник пока не указан'}</span>}</div>
  </article>;
}
