import {queryOptions} from '@tanstack/react-query';
import {getParticipant,getModeration} from './marks.functions';
export const participantQuery=()=>queryOptions({queryKey:['participant'],queryFn:()=>getParticipant()});
export const moderationQuery=(status:'pending'|'approved'|'rejected'|'all'='pending',page=0)=>queryOptions({queryKey:['moderation',status,page],queryFn:()=>getModeration({data:{status,page}})});
