import { createServerFn } from '@tanstack/react-start';
import { allRows } from "./all-rows";
import { getRequestHeader, getRequestIP } from '@tanstack/react-start/server';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { z } from 'zod';
import { cardInput, cardSave, storyInput } from './surname-rules';
import { familyKey } from './family-normalization';
import { dayAgo, overDailyLimit, requireCaptcha, STORIES_PER_DAY } from './write-guard';

export const submitStory = createServerFn({method:'POST'}).inputValidator((v:unknown)=>storyInput.parse(v)).handler(async({data})=>{
  if(data.website) throw new Error('Не удалось отправить историю');
  const {supabaseAdmin:db} = await import('@/integrations/supabase/client.server');
  const bearer = getRequestHeader('authorization');
  if(!bearer) throw new Error('Войдите, чтобы отправить историю');
  let userId: string|null = null;
  {
    const result = await db.auth.getUser(bearer.replace(/^Bearer /,''));
    if(result.error || !result.data.user) throw new Error('Войдите повторно');
    userId = result.data.user.id;
    const banned = await db.from('site_bans').select('user_id').eq('user_id',userId).maybeSingle();
    if(banned.error || banned.data) throw new Error('Отправка историй недоступна');
    const review = await (db as unknown as {from:(table:string)=>any}).from('surname_reviews').select('status').eq('user_id',userId).maybeSingle();
    if(review.data?.status==='pending' || review.data?.status==='rejected') throw new Error('Пока фамилия не принята, напишите в поддержку.');
    if(!result.data.user.email_confirmed_at) throw new Error('Подтвердите почту. Письмо пришло на ваш адрес.');
    await requireCaptcha(data.captcha);
    const since = dayAgo();
    const recent = await db.from('story_submissions').select('id',{count:'exact',head:true}).eq('user_id',userId).gte('created_at',since);
    if(recent.error) throw new Error('Не удалось проверить истории');
    if(overDailyLimit(recent.count??0,STORIES_PER_DAY)) throw new Error('За сутки можно отправить не больше пяти историй.');
  }
  const family = await db.from('families').select('id').eq('id',data.familyId).maybeSingle();
  if(!family.data) throw new Error('Фамилия не найдена');
  const ip = getRequestIP({xForwardedFor:true}) ?? 'unknown';
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(`stories|${process.env['LOVABLE_CRON_SECRET']??''}|${userId??ip}`));
  const bucket = Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
  const slot = await db.rpc('claim_story_slot',{_bucket:bucket});
  if(slot.error || !slot.data) throw new Error('Подождите минуту перед следующей отправкой истории.');
  const result = await db.from('story_submissions').insert({family_id:data.familyId,user_id:userId,kind:data.kind,text:data.text,source_url:data.sourceUrl,contact_consent:data.contactConsent,status:'pending'});
  if(result.error) throw new Error('Не удалось сохранить историю. Попробуйте позже.');
  return {saved:true};
});

export const getSurnameAdmin = createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  const role = await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error || !role.data) throw new Error('Нет прав администратора');
  const [families,cards,details,submissions,aliasRows] = await Promise.all([
    allRows((a,b)=>context.supabase.from('families').select('id,name,slug,aliases').order('name').order('id').range(a,b)),
    allRows((a,b)=>context.supabase.from('surname_cards').select('*').order('sort_order').order('id').range(a,b)),
    allRows((a,b)=>context.supabase.from('family_details').select('*').order('family_id').range(a,b)),
    context.supabase.from('story_submissions').select('*').order('created_at',{ascending:false}),
    allRows((a,b)=>context.supabase.from('family_aliases').select('alias,family_id').order('alias').order('family_id').range(a,b)),
  ]);
  if(families.error||cards.error||details.error||submissions.error||aliasRows.error) throw new Error('Не удалось загрузить истории');
  return {families:families.data.map(family=>({...family,aliases:[...new Set([...family.aliases,...aliasRows.data.filter(row=>row.family_id===family.id).map(row=>row.alias)])]})),cards:cards.data,details:details.data,submissions:submissions.data};
});
const adminInput = z.discriminatedUnion('action',[
  z.object({action:z.literal('merge'),source:z.string().uuid(),target:z.string().uuid()}),
  z.object({action:z.literal('card'),card:cardSave}),
  z.object({action:z.literal('delete'),id:z.string().uuid()}),
  z.object({action:z.literal('details'),family_id:z.string().uuid(),home_villages:z.array(z.string().trim().max(200)).max(30),region:z.string().trim().max(300),progenitor:z.string().trim().max(200),related_family_ids:z.array(z.string().uuid()).max(50),related_family_names:z.array(z.string().trim().min(1).max(100)).max(50)}),
  z.object({action:z.literal('order'),cards:z.array(cardInput.extend({id:z.string().uuid()})).max(100)}),
  z.object({action:z.literal('submission'),id:z.string().uuid(),status:z.enum(['accepted','rejected'])}),
  z.object({action:z.literal('alias'),familyId:z.string().uuid(),alias:z.string().trim().min(1).max(150)}),
]);
export const editSurname = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((v:unknown)=>adminInput.parse(v)).handler(async({data,context})=>{
  const role = await context.supabase.rpc('has_role',{_user_id:context.userId,_role:'admin'});
  if(role.error || !role.data) throw new Error('Нет прав администратора');
  const db = context.supabase;
  let error;
  if(data.action==='merge') { error=(await db.rpc('merge_families',{_source:data.source,_target:data.target})).error; }
  else if(data.action==='card') {
    const {id,...card}=data.card;
    const result = id ? await db.from('surname_cards').update(card).eq('id',id) : await db.from('surname_cards').insert({...card,created_by:context.userId}); error=result.error;
  } else if(data.action==='delete') { error=(await db.from('surname_cards').delete().eq('id',data.id)).error; }
  else if(data.action==='details') { const {action,...details}=data; error=(await db.from('family_details').upsert(details)).error; }
  else if(data.action==='order') { if(data.cards.length) error=(await db.from('surname_cards').upsert(data.cards)).error; }
  else if(data.action==='alias') {
    const {supabaseAdmin}=await import('@/integrations/supabase/client.server');
    const alias=data.alias.trim();
    const key=familyKey(alias);
    const [current,sameKey,spellings]=await Promise.all([
      supabaseAdmin.from('families').select('id,aliases').eq('id',data.familyId).maybeSingle(),
      supabaseAdmin.from('families').select('id,name').eq('canonical_key',key),
      supabaseAdmin.from('family_aliases').select('family_id').eq('alias_key',key),
    ]);
    if(!current.data) throw new Error('Фамилия не найдена');
    if(spellings.error||sameKey.error) throw new Error('Не удалось проверить вариант написания');
    if(spellings.data.some(row=>row.family_id===data.familyId)) throw new Error('Такой вариант уже есть');
    const other=spellings.data.find(row=>row.family_id!==data.familyId)??sameKey.data.find(row=>row.id!==data.familyId);
    if(other) throw new Error('Это написание уже относится к другой фамилии. Объедините их, если это один род.');
    const inserted=await supabaseAdmin.from('family_aliases').insert({alias,family_id:data.familyId});
    if(inserted.error) throw new Error('Не удалось сохранить вариант написания');
    error=(await supabaseAdmin.from('families').update({aliases:[...new Set([...current.data.aliases,alias])]}).eq('id',data.familyId)).error;
  }
  else { error=(await db.from('story_submissions').update({status:data.status}).eq('id',data.id)).error; }
  if(error) throw new Error('Не удалось сохранить изменения');
  return {saved:true};
});