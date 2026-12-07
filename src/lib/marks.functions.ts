import {createServerFn} from '@tanstack/react-start';
import {getRequestHeader,getRequestIP} from '@tanstack/react-start/server';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {markSubmission,profileInput,reviewInput} from './marks-rules';
import {z} from 'zod';
import {resolveCoordinates} from './coordinate-resolution';
export const submitMark=createServerFn({method:'POST'}).inputValidator((v:unknown)=>markSubmission.parse(v)).handler(async({data})=>{
 if(data.website)throw new Error('Не удалось отправить заявку');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const token=getRequestHeader('authorization')?.replace(/^Bearer /,'');let userId:string|null=null;
 if(token){const {data:user,error}=await db.auth.getUser(token);if(error||!user.user)throw new Error('Войдите повторно');userId=user.user.id;}
 const ip=getRequestIP({xForwardedFor:true})??'unknown';const raw=new TextEncoder().encode(`${process.env['LOVABLE_CRON_SECRET']}|${ip}|${userId??'guest'}`);const hash=await crypto.subtle.digest('SHA-256',raw);const bucket=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
 const slot=await db.rpc('claim_point_slot',{_bucket:bucket});if(slot.error||!slot.data)throw new Error('Подождите минуту перед следующей отправкой.');
 let familyId=data.familyId;
 if(data.familyName){const result=await db.rpc('resolve_family',{_name:data.familyName});if(result.error)throw new Error('Не удалось сохранить фамилию');familyId=result.data;}
 if(!familyId)throw new Error('Не удалось сохранить фамилию');
 const {data:point,error}=await db.from('map_points').insert({family_id:familyId,user_id:userId,country:data.country,city:data.city||null,status:'pending',consent_to_publish:true}).select('id,guest_delete_token').single();if(error||!point)throw new Error('Не удалось сохранить отметку');
 return {saved:true,id:point.id,deleteToken:userId?null:point.guest_delete_token};
});
export const getParticipant=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const [roles,profile,marks,consent]=await Promise.all([context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),context.supabase.from('profiles').select('display_name,avatar_path,family_name,surname_form,country,city,about,show_on_map,allow_messages,email_notifications,processing_consent_at').eq('id',context.userId).maybeSingle(),context.supabase.from('map_points').select('id,country,city,status,moderation_note,families(name)').eq('user_id',context.userId).order('created_at',{ascending:false}),context.supabase.from('registration_consents').select('accepted_at').eq('user_id',context.userId).maybeSingle()]);
 if(roles.error||profile.error||marks.error)throw new Error('Не удалось загрузить профиль');let avatarUrl:string|null=null;
 if(profile.data?.avatar_path){const {data}=await context.supabase.storage.from('participant-avatars').createSignedUrl(profile.data.avatar_path,600);avatarUrl=data?.signedUrl??null;}
 return {userId:context.userId,profile:profile.data,avatarUrl,moderator:roles.data===true,marks:marks.data,consented:Boolean(consent.data)};
});
export const saveProfile=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>profileInput.parse(v)).handler(async({data,context})=>{
 if(data.avatarPath&&!data.avatarPath.startsWith(`${context.userId}/`))throw new Error('Недопустимое фото');
 const {error}=await context.supabase.from('profiles').upsert({id:context.userId,display_name:data.name,family_name:data.familyName,country:data.country,city:data.city,about:data.about,show_on_map:data.showOnMap,allow_messages:data.allowMessages,email_notifications:data.emailNotifications,avatar_path:data.avatarPath,surname_form:data.surnameForm,processing_consent_at:new Date().toISOString()});if(error)throw new Error('Не удалось сохранить профиль');
 await context.supabase.from('registration_consents').upsert({user_id:context.userId});return {saved:true};
});
export const getModeration=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!role.data)return {allowed:false,marks:[]};
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {data,error}=await db.from('map_points').select('id,country,city,status,created_at,moderation_note,families(name)').order('created_at',{ascending:false});if(error)throw new Error('Не удалось загрузить очередь');return {allowed:true,marks:data};
});
export const reviewMark=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>reviewInput.parse(v)).handler(async({data,context})=>{
 const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!role.data)throw new Error('Нет прав администратора');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const row=await db.from('map_points').select('country,city,status,consent_to_publish').eq('id',data.id).single();if(!row.data||row.data.status!=='pending')throw new Error('Заявка уже рассмотрена');
 let coords={latitude:null as number|null,longitude:null as number|null};let coordinateSource='none';if(data.decision==='approved'){if(!row.data.consent_to_publish)throw new Error('Нет согласия на показ');const {cityCoordinates}=await import('./map-points.server');const resolved=await resolveCoordinates(row.data.country,()=>row.data.city?cityCoordinates(row.data.country,row.data.city):Promise.resolve(null),data.coordinates);if(!resolved.coordinates)return {saved:false,manualRequired:true,coordinateSource:resolved.source};coords=resolved.coordinates;coordinateSource=resolved.source;}
 const {data:rows,error}=await db.from('map_points').update({status:data.decision,...coords,moderation_note:data.note||null,reviewed_at:new Date().toISOString(),reviewed_by:context.userId}).eq('id',data.id).eq('status','pending').select('id');if(error||!rows?.length)throw new Error('Решение не сохранено');return {saved:true,manualRequired:false,coordinateSource};
});
export const deleteAccount=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const files=await db.storage.from('participant-avatars').list(context.userId);if(files.data?.length){const removed=await db.storage.from('participant-avatars').remove(files.data.map(f=>`${context.userId}/${f.name}`));if(removed.error)throw new Error('Не удалось удалить фото');}
 for(const table of ['map_points','participant_marks','registration_consents'] as const){const result=await db.from(table).delete().eq('user_id',context.userId);if(result.error)throw new Error('Не удалось удалить данные');}
 const deleted=await db.auth.admin.deleteUser(context.userId);if(deleted.error)throw new Error('Не удалось удалить аккаунт');return {deleted:true};
});
export const deleteGuestPoint=createServerFn({method:'POST'}).inputValidator((v:unknown)=>z.object({id:z.string().uuid(),token:z.string().uuid()}).parse(v)).handler(async({data})=>{const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const {error}=await db.from('map_points').delete().eq('id',data.id).eq('guest_delete_token',data.token).is('user_id',null);if(error)throw new Error('Не удалось удалить отметку');return {deleted:true};});
// Массовое одобрение точек из переписи: по одной, тем же путём координат, что и обычное одобрение
// (cityCoordinates с кэшем city_geocodes). Одобряется только точка с найденным городом; без города,
// без найденного места или с одной страной она остаётся в очереди с пометкой «нужны координаты вручную».
const CENSUS='Перепись осетин';
const MANUAL=' · нужны координаты вручную';
// Названия, которые Nominatim находит, но не там: «Крым» — регион, а не город (находится село в Ростовской обл.),
// «Неаполи» на Крите путается с Неаполисом в Лаконии. Их координаты ставятся вручную.
const AMBIGUOUS_CITIES=new Set(['крым','неаполи']);
async function requireAdmin(context:{supabase:{rpc:(fn:'has_role',args:{_user_id:string;_role:'admin'})=>PromiseLike<{data:unknown}>};userId:string}){const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(role.data!==true)throw new Error('Нет прав администратора');}
export const getCensusStatus=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 await requireAdmin(context);const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const {data,error}=await db.from('map_points').select('id,country,city,status,moderation_note,families(name)').like('moderation_note',`${CENSUS}%`).limit(5000);if(error)throw new Error('Не удалось загрузить точки переписи');
 const pending=data.filter(p=>p.status==='pending');const manual=pending.filter(p=>!p.city?.trim()||AMBIGUOUS_CITIES.has(p.city.trim().toLowerCase())||p.moderation_note?.endsWith(MANUAL));
 return {geocoder:'openstreetmap' as const,googleFallback:Boolean(process.env['GOOGLE_MAPS_API_KEY']),approved:data.filter(p=>p.status==='approved').length,queue:pending.filter(p=>!manual.includes(p)).map(p=>p.id),manual:manual.map(p=>({id:p.id,country:p.country,city:p.city,family:p.families?.name??''}))};
});
export const approveCensusPoint=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 await requireAdmin(context);const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const row=await db.from('map_points').select('country,city,status,consent_to_publish,moderation_note').eq('id',data.id).single();
 if(!row.data||row.data.status!=='pending'||!row.data.moderation_note?.startsWith(CENSUS))return {result:'skipped' as const};
 const markManual=async()=>{if(!row.data.moderation_note?.endsWith(MANUAL))await db.from('map_points').update({moderation_note:`${row.data.moderation_note}${MANUAL}`}).eq('id',data.id).eq('status','pending');return {result:'manual' as const};};
 if(!row.data.consent_to_publish||!row.data.city?.trim()||AMBIGUOUS_CITIES.has(row.data.city.trim().toLowerCase()))return markManual();
 const {cityCoordinatesWithSource}=await import('./map-points.server');let coords:{latitude:number;longitude:number}|null=null;let network=false;
 try{const found=await cityCoordinatesWithSource(row.data.country,row.data.city);coords=found.coords;network=!found.cached;}catch(e){const message=e instanceof Error?e.message:'';network=true;
  // В ручной список идёт только «место не найдено». Сбой сервиса координат или таймаут останавливают
  // прогон: иначе все точки ушли бы в ручной список.
  if(!message.startsWith('Не найден'))throw new Error(message.startsWith('Определение')||message.startsWith('Сервис')?message:'Сервис координат не ответил, попробуйте снова');}
 if(!coords)return {...await markManual(),network};
 const {data:rows,error}=await db.from('map_points').update({status:'approved',latitude:coords.latitude,longitude:coords.longitude,reviewed_at:new Date().toISOString(),reviewed_by:context.userId}).eq('id',data.id).eq('status','pending').select('id');
 if(error||!rows?.length)throw new Error('Решение не сохранено');return {result:'approved' as const,network};
});
