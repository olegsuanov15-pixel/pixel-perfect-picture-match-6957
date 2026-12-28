import {createServerFn} from '@tanstack/react-start';
import {getRequestIP} from '@tanstack/react-start/server';
import {requireSupabaseAuth} from '@/integrations/supabase/auth-middleware';
import {claimLookup,markSubmission,profileInput,reviewInput} from './marks-rules';
import {z} from 'zod';
import {resolveCoordinates} from './coordinate-resolution';
import {familyNamePattern,MODERATION_STATUSES,moderationRange} from './moderation-page';
import {familyKey} from './family-normalization';
import {placeDecision,samePlace} from './mark-claim';
import {canonicalCity,canonicalCountry} from './place-suggest';
import {matchCountry} from './place-match';
import {placeReview} from './place-review';

/** Страна только из списка: точное название или ровно один уверенный вариант опечатки («Росссия» → «Россия»). */
function listedCountry(value:string){const match=matchCountry(value);if(match.kind==='exact'||match.kind==='confident')return match.name;throw new Error('Выберите страну из списка');}
import {familyExists} from './support.functions';
import {dayAgo,overDailyLimit,RELATIVE_MARKS_PER_DAY,requireCaptcha,requireConfirmedEmail} from './write-guard';
import {allRows} from './all-rows';

type ClaimDb={from:(table:'families'|'family_aliases'|'map_points')=>any;rpc:(fn:'resolve_family',args:{_name:string})=>PromiseLike<{data:string|null;error:{message:string}|null}>};

/** Фамилия уже в каталоге. Новую здесь не создаём: вопрос «это вы?» не должен плодить фамилии. */
async function existingFamilyId(db:ClaimDb,name:string){
 const key=familyKey(name);if(!key)return null;
 // Название фамилии сильнее написания; написание, общее для нескольких фамилий, ни к одной не ведёт.
 const family=await db.from('families').select('id').eq('canonical_key',key).limit(1).maybeSingle();
 if(family.data?.id)return family.data.id as string;
 const alias=await db.from('family_aliases').select('family_id').eq('alias_key',key);
 const ids=[...new Set(((alias.data??[]) as {family_id:string}[]).map(row=>row.family_id))];
 return ids.length===1?ids[0]!:null;
}

/** Одобренные отметки этой фамилии в этом месте, ещё не привязанные к аккаунту. Номера наружу не отдаём. */
async function claimableMarks(db:ClaimDb,familyName:string,country:string,city:string){
 const familyId=await existingFamilyId(db,familyName);if(!familyId)return [];
 const rows=await allRows<{id:string;country:string;city:string|null;submitted_by:string|null}>((from,to)=>db.from('map_points').select('id,country,city,submitted_by').eq('family_id',familyId).is('user_id',null).eq('status','approved').eq('consent_to_publish',true).order('id').range(from,to));
 if(rows.error)throw new Error('Не удалось проверить отметки');
 return rows.data.filter(row=>samePlace(row.country,country)&&samePlace(row.city,city));
}

async function refuseIfBanned(userId:string){
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const banned=await db.from('site_bans').select('user_id').eq('user_id',userId).maybeSingle();
 if(banned.data)throw new Error('Аккаунт заблокирован. Напишите в поддержку, если хотите обжаловать.');
}
export const claimMark=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>claimLookup.parse(v)).handler(async({data,context})=>{
 await refuseIfBanned(context.userId);
 await requireConfirmedEmail(context.supabase);
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const own=await db.from('map_points').select('id').eq('user_id',context.userId).neq('status','rejected').limit(1);
 if(own.error)throw new Error('Не удалось проверить ваши отметки');
 if(own.data?.length)throw new Error('Ваша точка уже создана. Если хотите поменять страну или город, это можно сделать в личном кабинете');
 const marks=await claimableMarks(db as unknown as ClaimDb,data.familyName,data.country,data.city);
 if(marks.length===0)throw new Error('Эта отметка уже сохранена за другим человеком или её нет');
 if(marks.length>1)throw new Error('Таких отметок несколько. Сохранить одну за вами нельзя');
 const saved=await db.from('map_points').update({user_id:context.userId}).eq('id',marks[0]!.id).is('user_id',null).select('id');
 if(saved.error||!saved.data?.length)throw new Error('Эта отметка уже сохранена за другим человеком или её нет');
 const {clearCatalogSnapshot}=await import('./catalog-snapshot');clearCatalogSnapshot();
 return {claimed:true as const};
});

export const placeQuestion=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const own=await db.from('map_points').select('id').eq('user_id',context.userId).neq('status','rejected').limit(1);
 if(own.error)throw new Error('Не удалось проверить ваши отметки');
 if(own.data?.length)return {ask:false as const,familyName:'',country:'',city:''};
 const profile=await context.supabase.from('profiles').select('family_name,country,city').eq('id',context.userId).maybeSingle();
 const familyName=profile.data?.family_name?.trim()??'';
 const country=profile.data?.country?.trim()??'';
 const city=profile.data?.city?.trim()??'';
 if(!familyName||!country||!city)return {ask:false as const,familyName:'',country:'',city:''};
 const open=await claimableMarks(db as unknown as ClaimDb,familyName,country,city);
 if(placeDecision(open.map(row=>({submittedBy:row.submitted_by})))!=='ask')return {ask:false as const,familyName:'',country:'',city:''};
 return {ask:true as const,familyName,country,city};
});

export const declinePlace=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 await refuseIfBanned(context.userId);
 await requireConfirmedEmail(context.supabase);
 const profile=await context.supabase.from('profiles').select('family_name,country,city').eq('id',context.userId).maybeSingle();
 const familyName=profile.data?.family_name?.trim()??'';
 const country=profile.data?.country?.trim()??'';
 const city=profile.data?.city?.trim()??'';
 if(!familyName||!country||!city)throw new Error('Сначала укажите фамилию, страну и город');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const placed=await placeSelfMark(db as unknown as ClaimDb,context.userId,familyName,country,city,'create');
 if(placed!=='unchanged'){const {clearCatalogSnapshot}=await import('./catalog-snapshot');clearCatalogSnapshot();}
 return {saved:true as const,placed};
});

export const submitMark=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>markSubmission.parse(v)).handler(async({data,context})=>{
 if(data.website)throw new Error('Не удалось отправить заявку');
 if(data.who!=='other')throw new Error('Своя точка появляется после регистрации. Родственника можно добавить отдельно');
 await refuseIfBanned(context.userId);
 await requireConfirmedEmail(context.supabase);
 await requireCaptcha(data.captcha);
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const recent=await (db as unknown as {from:(table:string)=>any}).from('map_points').select('id',{count:'exact',head:true}).eq('submitted_by',context.userId).gte('created_at',dayAgo());
 if(recent.error)throw new Error('Не удалось проверить отметки');
 if(overDailyLimit(recent.count??0,RELATIVE_MARKS_PER_DAY))throw new Error('За сутки можно добавить не больше пяти отметок.');
 const review=await (db as unknown as {from:(table:string)=>any}).from('surname_reviews').select('status').eq('user_id',context.userId).maybeSingle();
 if(review.data?.status==='pending'||review.data?.status==='rejected')throw new Error('Пока фамилия не принята, напишите в поддержку.');
 if(data.familyName&&!(await familyExists(db as never,data.familyName)))throw new Error('Такой фамилии нет в списке. Напишите в поддержку.');
 const ip=getRequestIP({xForwardedFor:true})??'unknown';const raw=new TextEncoder().encode(`${process.env['LOVABLE_CRON_SECRET']}|${ip}|${context.userId}`);const hash=await crypto.subtle.digest('SHA-256',raw);const bucket=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('');
 const slot=await db.rpc('claim_point_slot',{_bucket:bucket});if(slot.error||!slot.data)throw new Error('Подождите минуту перед следующей отправкой.');
 let familyId=data.familyId;
 if(data.familyName){const result=await db.rpc('resolve_family',{_name:data.familyName});if(result.error)throw new Error('Не удалось сохранить фамилию');familyId=result.data;}
 if(!familyId)throw new Error('Не удалось сохранить фамилию');
 const country=listedCountry(data.country);const city=canonicalCity(country,data.city);
 // Исходный текст участника хранится отдельно: исправления модератора его не стирают.
 const {data:point,error}=await db.from('map_points').insert({family_id:familyId,user_id:null,submitted_by:context.userId,country,city,country_original:data.countryTyped||data.country,city_original:data.cityTyped||data.city,status:'pending',consent_to_publish:true} as never).select('id').single();if(error||!point)throw new Error('Не удалось сохранить отметку');
 return {saved:true as const,claim:false as const,count:0,id:point.id,deleteToken:null};
});
export const getParticipant=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const [roles,profile,marks,consent]=await Promise.all([context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'}),context.supabase.from('profiles').select('display_name,avatar_path,family_name,surname_form,country,city,about,show_on_map,allow_messages,email_notifications,processing_consent_at').eq('id',context.userId).maybeSingle(),context.supabase.from('map_points').select('id,country,city,status,moderation_note,families(name)').eq('user_id',context.userId).order('created_at',{ascending:false}),context.supabase.from('registration_consents').select('accepted_at').eq('user_id',context.userId).maybeSingle()]);
 if(roles.error||profile.error||marks.error)throw new Error('Не удалось загрузить профиль');let avatarUrl:string|null=null;
 if(profile.data?.avatar_path){const {data}=await context.supabase.storage.from('participant-avatars').createSignedUrl(profile.data.avatar_path,600);avatarUrl=data?.signedUrl??null;}
 const review=await (context.supabase as unknown as {from:(table:string)=>any}).from('surname_reviews').select('surname,relation,relative_surname,explanation,status').eq('user_id',context.userId).maybeSingle();
 const banned=await context.supabase.from('site_bans').select('user_id').eq('user_id',context.userId).maybeSingle();
 return {userId:context.userId,profile:profile.data,avatarUrl,moderator:roles.data===true,marks:marks.data,consented:Boolean(consent.data),review:review.error?null:review.data,banned:Boolean(banned.data)};
});
async function placeSelfMark(db:ClaimDb,userId:string,familyName:string,country:string,city:string,force?:'create'){
 const original={country_original:country,city_original:city||null};
 country=canonicalCountry(country);city=canonicalCity(country,city);
 const own=await db.from('map_points').select('id,country,city,status,latitude,longitude').eq('user_id',userId).neq('status','rejected').order('created_at',{ascending:false}).limit(1);
 if(own.error)throw new Error('Не удалось проверить ваши отметки');
 const current=own.data?.[0] as {id:string;country:string;city:string|null;status:string;latitude:number|null;longitude:number|null}|undefined;
 const same=Boolean(current&&samePlace(current.country,country)&&samePlace(current.city,city));
 if(current&&same&&current.status==='approved'&&current.latitude!=null&&current.longitude!=null)return 'unchanged' as const;
 const {cityCoordinates}=await import('./map-points.server');
 const resolved=await resolveCoordinates(country,()=>city?cityCoordinates(country,city):Promise.resolve(null),undefined,city);
 const coords=resolved.coordinates??{latitude:null,longitude:null};
 // Город не найден (в Осетии, России и Грузии в центр страны не ставим): без точки, на проверку модератору.
 const status=resolved.coordinates?'approved':'pending';
 if(current){
  const updated=await db.from('map_points').update({country,city:city||null,...original,...coords,status,consent_to_publish:true}).eq('id',current.id).eq('user_id',userId).select('id');
  if(updated.error||!updated.data?.length)throw new Error('Не удалось обновить точку на карте');
  return same?'created' as const:'moved' as const;
 }
 if(force!=='create'){
  const open=await claimableMarks(db,familyName,country,city);
  const decision=placeDecision(open.map(row=>({submittedBy:row.submitted_by})));
  if(decision==='ask')return 'ask' as const;
  if(decision==='bind'){
   const bound=await db.from('map_points').update({user_id:userId,country,city:city||null,...coords,status,consent_to_publish:true}).eq('id',open[0]!.id).is('user_id',null).select('id');
   if(bound.data?.length)return 'claimed' as const;
  }
 }
 const family=await db.rpc('resolve_family',{_name:familyName});
 if(family.error||!family.data)throw new Error('Не удалось сохранить фамилию');
 const inserted=await db.from('map_points').insert({family_id:family.data,user_id:userId,submitted_by:userId,country,city:city||null,...original,status,consent_to_publish:true,...coords} as never).select('id');
 if(inserted.error||!inserted.data?.length)throw new Error('Не удалось создать точку на карте');
 return 'created' as const;
}
export const saveProfile=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>profileInput.parse(v)).handler(async({data,context})=>{
 if(data.avatarPath&&!data.avatarPath.startsWith(`${context.userId}/`))throw new Error('Недопустимое фото');
 await refuseIfBanned(context.userId);
 await requireConfirmedEmail(context.supabase);
 await requireCaptcha(data.captcha);
 const {supabaseAdmin:gate}=await import('@/integrations/supabase/client.server');
 if(!(await familyExists(gate as never,data.familyName)))throw new Error('Такой фамилии нет в списке. Заполните пояснение ниже.');
 const country=listedCountry(data.country);const city=canonicalCity(country,data.city);
 const {error}=await context.supabase.from('profiles').upsert({id:context.userId,display_name:data.name,family_name:data.familyName,country,city,about:data.about,show_on_map:data.showOnMap,allow_messages:data.allowMessages,email_notifications:data.emailNotifications,avatar_path:data.avatarPath,surname_form:data.surnameForm,processing_consent_at:new Date().toISOString()});if(error)throw new Error('Не удалось сохранить профиль');
 await context.supabase.from('registration_consents').upsert({user_id:context.userId});
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const placed=await placeSelfMark(db as unknown as ClaimDb,context.userId,data.familyName,country,city);
 if(placed!=='unchanged'&&placed!=='ask'){const {clearCatalogSnapshot}=await import('./catalog-snapshot');clearCatalogSnapshot();}
 return {saved:true,placed};
});
const moderationInput=z.object({status:z.enum(MODERATION_STATUSES).default('pending'),q:z.string().max(100).default(''),page:z.number().int().min(0).max(10_000).default(0)});
export const getModeration=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>moderationInput.parse(v??{})).handler(async({data,context})=>{
 const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!role.data)return {allowed:false,marks:[],total:0,page:0};
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const pattern=familyNamePattern(data.q);
 const base='id,country,city,country_original,city_original,latitude,longitude,status,created_at,moderation_note,user_id';const columns=pattern?`${base},families!inner(name)`:`${base},families(name)`;
 const request=db.from('map_points').select(columns,{count:'exact'});
 const filtered=data.status==='all'?request:request.eq('status',data.status);
 const named=pattern?filtered.filter('families.name','match',pattern):filtered;
 const {from,to}=moderationRange(data.page);
 const {data:marks,error,count}=await named.order('created_at',{ascending:false}).order('id',{ascending:false}).range(from,to);
 if(error)throw new Error('Не удалось загрузить очередь');
 const ids=(marks??[]).map(mark=>mark.id);
 const senders=ids.length?await (db as unknown as {from:(table:string)=>any}).from('map_points').select('id,submitted_by').in('id',ids):{data:[] as {id:string;submitted_by:string|null}[]};
 const senderOf=new Map<string,string|null>((senders.data??[]).map((row:{id:string;submitted_by:string|null}):[string,string|null]=>[row.id,row.submitted_by]));
 const {ossetiaPlaces}=await import('./map-points.server');const places=await ossetiaPlaces();
 return {allowed:true,marks:(marks??[] as never[]).map((mark:any)=>({...mark,accountId:(mark.user_id??senderOf.get(mark.id)??null) as string|null,...placeReview(mark,places)})),total:count??0,page:data.page};
});
export const reviewMark=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>reviewInput.parse(v)).handler(async({data,context})=>{
 const role=await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});if(!role.data)throw new Error('Нет прав администратора');
 const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');const row=await db.from('map_points').select('country,city,status,consent_to_publish').eq('id',data.id).single();if(!row.data||row.data.status!=='pending')throw new Error('Заявка уже рассмотрена');
 let coords={latitude:null as number|null,longitude:null as number|null};let coordinateSource='none';if(data.decision==='approved'){if(!row.data.consent_to_publish)throw new Error('Нет согласия на показ');const {cityCoordinates}=await import('./map-points.server');const resolved=await resolveCoordinates(row.data.country,()=>row.data.city?cityCoordinates(row.data.country,row.data.city):Promise.resolve(null),data.coordinates,row.data.city);if(!resolved.coordinates)return {saved:false,manualRequired:true,coordinateSource:resolved.source};coords=resolved.coordinates;coordinateSource=resolved.source;}
 const {data:rows,error}=await db.from('map_points').update({status:data.decision,...coords,moderation_note:data.note||null,reviewed_at:new Date().toISOString(),reviewed_by:context.userId}).eq('id',data.id).eq('status','pending').select('id');if(error||!rows?.length)throw new Error('Решение не сохранено');const {clearCatalogSnapshot}=await import('./catalog-snapshot');clearCatalogSnapshot();return {saved:true,manualRequired:false,coordinateSource};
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

/** «Принять исправление» у заявки в очереди: страна и город из предложения, исходный текст участника остаётся в *_original. */
export const acceptPlaceFix=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>z.object({id:z.string().uuid()}).parse(v)).handler(async({data,context})=>{
 await requireAdmin(context);const {supabaseAdmin:db}=await import('@/integrations/supabase/client.server');
 const row=await (db as unknown as {from:(t:string)=>any}).from('map_points').select('country,city,country_original,city_original,status').eq('id',data.id).single();
 if(!row.data||row.data.status!=='pending')throw new Error('Заявка уже рассмотрена');
 // Предложение считается заново на сервере: кнопка не может подставить своё место.
 // Координаты прежнего текста сбрасываются: при одобрении они найдутся для исправленного города.
 const review=placeReview(row.data,[]);
 const country=review.cityFix?.country??review.countryFix??row.data.country;const city=review.cityFix?.city??row.data.city;
 if(country===row.data.country&&city===row.data.city)throw new Error('Исправлять нечего');
 const {data:rows,error}=await (db as unknown as {from:(t:string)=>any}).from('map_points').update({country,city,country_original:row.data.country_original??row.data.country,city_original:row.data.city_original??row.data.city,latitude:null,longitude:null}).eq('id',data.id).eq('status','pending').select('id');
 if(error||!rows?.length)throw new Error('Исправление не сохранено');
 return {country,city};
});
