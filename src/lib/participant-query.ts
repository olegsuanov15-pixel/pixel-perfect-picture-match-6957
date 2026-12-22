import {queryOptions} from '@tanstack/react-query';
import {getParticipant,getModeration,placeQuestion} from './marks.functions';
import type {ModerationStatus} from './moderation-page';
export const participantQuery=()=>queryOptions({queryKey:['participant'],queryFn:()=>getParticipant()});
export const placeQuestionQuery=()=>queryOptions({queryKey:['place-question'],queryFn:()=>placeQuestion()});
export const moderationQuery=(filter?:{status?:ModerationStatus;q?:string;page?:number})=> {
 const status=filter?.status??'pending';
 const q=filter?.q??'';
 const page=filter?.page??0;
 return queryOptions({queryKey:['moderation',status,q,page],queryFn:()=>getModeration({data:{status,q,page}})});
};
